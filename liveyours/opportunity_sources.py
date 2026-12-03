"""Safe, bounded public RSS and Atom feed handling for registered sources."""

from __future__ import annotations

import hashlib
import html
import http.client
import ipaddress
import re
import socket
import ssl
import threading
import time
from email.utils import parsedate_to_datetime
from concurrent.futures import ThreadPoolExecutor, TimeoutError as FutureTimeout
from dataclasses import dataclass
from defusedxml import ElementTree as ET
from defusedxml.common import DefusedXmlException
from urllib.parse import urljoin, urlsplit

MAX_FEED_URL_LENGTH = 2_048
MAX_FEED_BYTES = 512 * 1024
MAX_FEED_ENTRIES = 25
MAX_ENTRY_CHARS = 20_000
MAX_XML_NODES = 20_000
MAX_XML_DEPTH = 64
MAX_REDIRECTS = 2
DNS_TIMEOUT_SECONDS = 2
CONNECT_TIMEOUT_SECONDS = 3
TOTAL_FETCH_TIMEOUT_SECONDS = 15
ALLOWED_CONTENT_TYPES = {"application/atom+xml", "application/rss+xml", "application/xml", "text/xml"}
_DNS_POOL = ThreadPoolExecutor(max_workers=4, thread_name_prefix="feed-dns")
_DNS_SLOTS = threading.BoundedSemaphore(8)


class FeedSourceError(ValueError):
    """A safe, user-displayable feed failure code."""

    def __init__(self, code: str):
        self.code = code
        super().__init__(code)


@dataclass(frozen=True)
class FeedEntry:
    title: str
    url: str | None
    summary: str
    published_at: str | None
    external_id: str | None
    content_hash: str


@dataclass(frozen=True)
class FeedResponse:
    body: bytes
    content_type: str
    final_url: str


def _public_address(value: str) -> bool:
    try:
        address = ipaddress.ip_address(value)
    except ValueError:
        return False
    return address.is_global and not address.is_multicast


def resolve_public_addresses(hostname: str) -> list[str]:
    """Resolve once; reject the hostname if any answer is not globally routable."""
    if not _DNS_SLOTS.acquire(blocking=False):
        raise FeedSourceError("dns_busy")
    future = _DNS_POOL.submit(socket.getaddrinfo, hostname, 443, 0, socket.SOCK_STREAM)
    future.add_done_callback(lambda _future: _DNS_SLOTS.release())
    try:
        records = future.result(timeout=DNS_TIMEOUT_SECONDS)
    except FutureTimeout as exc:
        future.cancel()
        raise FeedSourceError("dns_timeout") from exc
    except OSError as exc:
        raise FeedSourceError("dns_failed") from exc
    addresses = list(dict.fromkeys(record[4][0] for record in records if record and record[4]))
    if not addresses:
        raise FeedSourceError("dns_failed")
    if any(not _public_address(address) for address in addresses):
        raise FeedSourceError("private_address")
    return addresses


def validate_feed_url(url: str, *, resolve: bool = True) -> dict[str, object]:
    if not isinstance(url, str) or not url or len(url) > MAX_FEED_URL_LENGTH:
        raise FeedSourceError("invalid_url")
    try:
        parsed = urlsplit(url)
        hostname = parsed.hostname
        port = parsed.port
    except ValueError as exc:
        raise FeedSourceError("invalid_url") from exc
    if (parsed.scheme.lower() != "https" or not hostname or parsed.username is not None
            or parsed.password is not None or port not in (None, 443)
            or parsed.fragment or "\\" in parsed.netloc):
        raise FeedSourceError("invalid_url")
    if hostname.endswith("."):
        hostname = hostname[:-1]
    try:
        canonical_host = hostname.encode("idna").decode("ascii").lower()
    except UnicodeError as exc:
        raise FeedSourceError("invalid_host") from exc
    if (not canonical_host or len(canonical_host) > 253 or canonical_host == "localhost"
            or canonical_host.endswith((".localhost", ".local", ".internal", ".test"))):
        raise FeedSourceError("invalid_host")
    try:
        ipaddress.ip_address(canonical_host)
    except ValueError:
        pass
    else:
        raise FeedSourceError("ip_literal")
    normalized = parsed._replace(scheme="https", netloc=canonical_host, fragment="").geturl()
    addresses = resolve_public_addresses(canonical_host) if resolve else None
    return {"url": normalized, "hostname": canonical_host, "addresses": addresses}


class _PinnedHTTPSConnection(http.client.HTTPSConnection):
    """Connect to an already-vetted IP while validating TLS for the URL hostname."""

    def __init__(self, hostname: str, address: str, timeout: float):
        self._pinned_address = address
        super().__init__(hostname, 443, timeout=timeout, context=ssl.create_default_context())

    def connect(self):
        raw = socket.create_connection((self._pinned_address, 443), self.timeout, self.source_address)
        self.sock = self._context.wrap_socket(raw, server_hostname=self.host)


def fetch_public_feed(url: str) -> FeedResponse:
    started = time.monotonic()
    current_url = url
    for redirect_count in range(MAX_REDIRECTS + 1):
        if time.monotonic() - started > TOTAL_FETCH_TIMEOUT_SECONDS:
            raise FeedSourceError("fetch_timeout")
        target = validate_feed_url(current_url, resolve=True)
        host = str(target["hostname"])
        addresses = target["addresses"]
        if not isinstance(addresses, list) or not addresses:
            raise FeedSourceError("dns_failed")
        remaining_time = TOTAL_FETCH_TIMEOUT_SECONDS - (time.monotonic() - started)
        if remaining_time <= 0:
            raise FeedSourceError("fetch_timeout")
        parsed = urlsplit(str(target["url"]))
        connection = _PinnedHTTPSConnection(host, addresses[0], min(CONNECT_TIMEOUT_SECONDS, remaining_time))
        try:
            path = parsed.path or "/"
            if parsed.query:
                path += "?" + parsed.query
            connection.request("GET", path, headers={
                "Accept": "application/atom+xml, application/rss+xml, application/xml, text/xml;q=0.9",
                "Accept-Encoding": "identity",
                "User-Agent": "LiveYours-OpportunityFeed/1.0",
                "Connection": "close",
            })
            response = connection.getresponse()
            if response.status in {301, 302, 303, 307, 308}:
                location = response.getheader("Location")
                if redirect_count >= MAX_REDIRECTS or not location:
                    raise FeedSourceError("redirect_limit")
                current_url = urljoin(str(target["url"]), location)
                continue
            if response.status != 200:
                raise FeedSourceError("http_error")
            content_type = response.getheader("Content-Type", "").split(";", 1)[0].strip().lower()
            if content_type not in ALLOWED_CONTENT_TYPES:
                raise FeedSourceError("unsupported_content_type")
            content_length = response.getheader("Content-Length")
            if content_length:
                try:
                    if int(content_length) > MAX_FEED_BYTES:
                        raise FeedSourceError("feed_too_large")
                except ValueError as exc:
                    raise FeedSourceError("invalid_content_length") from exc
            body_parts = []
            total = 0
            read_chunk = getattr(response, "read1", response.read)
            while total <= MAX_FEED_BYTES:
                remaining_time = TOTAL_FETCH_TIMEOUT_SECONDS - (time.monotonic() - started)
                if remaining_time <= 0:
                    raise FeedSourceError("fetch_timeout")
                if getattr(connection, "sock", None) is not None:
                    connection.sock.settimeout(min(CONNECT_TIMEOUT_SECONDS, remaining_time))
                chunk = read_chunk(min(64 * 1024, MAX_FEED_BYTES + 1 - total))
                if not chunk:
                    break
                body_parts.append(chunk)
                total += len(chunk)
            body = b"".join(body_parts)
            if len(body) > MAX_FEED_BYTES:
                raise FeedSourceError("feed_too_large")
            if time.monotonic() - started > TOTAL_FETCH_TIMEOUT_SECONDS:
                raise FeedSourceError("fetch_timeout")
            return FeedResponse(body, content_type, str(target["url"]))
        except (socket.timeout, TimeoutError) as exc:
            raise FeedSourceError("fetch_timeout") from exc
        except OSError as exc:
            raise FeedSourceError("fetch_failed") from exc
        finally:
            connection.close()
    raise FeedSourceError("redirect_limit")


def _local_name(tag: str) -> str:
    return tag.rsplit("}", 1)[-1].lower()


def _child_text(element: ET.Element, names: set[str]) -> str | None:
    for child in element:
        if _local_name(child.tag) in names:
            value = " ".join("".join(child.itertext()).split())
            if value:
                return value[:MAX_ENTRY_CHARS]
    return None


def _safe_text(value: str | None) -> str:
    text = html.unescape(value or "")
    text = re.sub(r"<[^>]{0,500}>", " ", text)
    return " ".join(text.split())[:MAX_ENTRY_CHARS]


def _entry_url(value: str | None) -> str | None:
    if not value or len(value) > MAX_FEED_URL_LENGTH:
        return None
    try:
        parsed = urlsplit(value.strip())
        if parsed.scheme.lower() in {"http", "https"} and parsed.hostname and not parsed.username and not parsed.password:
            return value.strip()
    except ValueError:
        pass
    return None


def _normalized_publication(value: str | None) -> str | None:
    if not value:
        return None
    try:
        parsed = parsedate_to_datetime(value)
        if parsed is not None:
            return parsed.isoformat()
    except (TypeError, ValueError, OverflowError):
        pass
    return value[:200]


def parse_feed(body: bytes, feed_type: str, max_entries: int = MAX_FEED_ENTRIES) -> tuple[list[FeedEntry], int]:
    if not isinstance(body, bytes) or len(body) > MAX_FEED_BYTES:
        raise FeedSourceError("feed_too_large")
    if isinstance(max_entries, bool) or not isinstance(max_entries, int) or not 1 <= max_entries <= MAX_FEED_ENTRIES:
        raise FeedSourceError("invalid_entry_limit")
    if re.search(rb"<!\s*(DOCTYPE|ENTITY)\b", body, re.IGNORECASE):
        raise FeedSourceError("unsafe_xml")
    try:
        root = ET.fromstring(body, forbid_dtd=True, forbid_entities=True, forbid_external=True)
    except (ET.ParseError, DefusedXmlException) as exc:
        raise FeedSourceError("malformed_xml") from exc
    stack = [(root, 1)]
    node_count = 0
    while stack:
        node, depth = stack.pop()
        node_count += 1
        if node_count > MAX_XML_NODES or depth > MAX_XML_DEPTH:
            raise FeedSourceError("xml_too_complex")
        stack.extend((child, depth + 1) for child in node)
    root_name = _local_name(root.tag)
    if feed_type == "rss":
        if root_name not in {"rss", "rdf"}:
            raise FeedSourceError("wrong_feed_type")
        items = [element for element in root.iter() if _local_name(element.tag) == "item"]
    elif feed_type == "atom":
        if root_name != "feed":
            raise FeedSourceError("wrong_feed_type")
        items = [element for element in root if _local_name(element.tag) == "entry"]
    else:
        raise FeedSourceError("wrong_feed_type")
    parsed: list[FeedEntry] = []
    for item in items[:max_entries]:
        title = _safe_text(_child_text(item, {"title"}))
        if feed_type == "rss":
            link = _entry_url(_child_text(item, {"link"}))
            summary = _safe_text(_child_text(item, {"description", "summary", "content:encoded", "encoded"}))
            external_id = _child_text(item, {"guid", "id"})
            published = _normalized_publication(_child_text(item, {"pubdate", "published", "updated", "date"}))
        else:
            links = [child for child in item if _local_name(child.tag) == "link"]
            alternate = next((child for child in links if child.attrib.get("rel", "alternate") == "alternate"), None)
            link = _entry_url(alternate.attrib.get("href") if alternate is not None else None)
            summary = _safe_text(_child_text(item, {"summary", "content"}))
            external_id = _child_text(item, {"id"})
            published = _normalized_publication(_child_text(item, {"published", "updated"}))
        combined = "\n".join(value for value in (title, summary) if value)[:MAX_ENTRY_CHARS]
        digest = hashlib.sha256(combined.encode("utf-8")).hexdigest()
        parsed.append(FeedEntry(title[:500], link, summary, published, external_id[:MAX_FEED_URL_LENGTH] if external_id else None, digest))
    return parsed, len(items)
