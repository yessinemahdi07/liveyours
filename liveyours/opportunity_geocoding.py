"""Conservative city geocoding for reviewed public opportunity postings."""

import re
import os
import unicodedata
import json
import ipaddress
import math
from urllib.parse import urlsplit

import requests

NOMINATIM_SEARCH_URL = "https://nominatim.openstreetmap.org/search"
USER_AGENT = "LiveYours/1.0 (https://github.com/yessinemahdi07/liveyours)"
MAX_RESPONSE_BYTES = 64 * 1024
_CITY_TYPES = {"city", "town", "village", "municipality"}
_MAX_CITY_RESULT_SPREAD_KM = 5


def _key(value: object) -> str:
    normalized = unicodedata.normalize("NFKD", str(value or "").casefold())
    return " ".join("".join(char for char in normalized if not unicodedata.combining(char)).split())


def geocode_explicit_city(city: str, country: str) -> dict[str, float] | None:
    """Return coordinates only for a unique city-level result matching both inputs."""
    city, country = str(city or "").strip(), str(country or "").strip()
    if not city or not country or len(city) > 100 or len(country) > 100:
        return None
    endpoint = os.environ.get("OPPORTUNITY_GEOCODER_URL", NOMINATIM_SEARCH_URL).strip()
    try:
        parsed = urlsplit(endpoint)
        hostname = parsed.hostname
        port = parsed.port
    except ValueError:
        return None
    if parsed.scheme != "https" or not hostname or parsed.username or parsed.password or parsed.query or parsed.fragment or (port is not None and port != 443):
        return None
    if hostname.casefold() == "localhost" or hostname.casefold().endswith((".localhost", ".local")):
        return None
    try:
        if not ipaddress.ip_address(hostname).is_global:
            return None
    except ValueError:
        pass
    try:
        response = requests.get(
            endpoint,
            params={"city": city, "country": country, "format": "jsonv2", "addressdetails": 1, "limit": 5},
            headers={"User-Agent": USER_AGENT},
            timeout=(3, 5),
            allow_redirects=False,
            stream=True,
        )
        response.raise_for_status()
        body = bytearray()
        for chunk in response.iter_content(chunk_size=8192):
            if not chunk:
                continue
            if len(body) + len(chunk) > MAX_RESPONSE_BYTES:
                return None
            body.extend(chunk)
        results = json.loads(body.decode("utf-8"))
    except (requests.RequestException, ValueError, TypeError):
        return None
    finally:
        if "response" in locals():
            response.close()

    expected_city, expected_country = _key(city), _key(country)
    matches: list[tuple[float, float]] = []
    for result in results if isinstance(results, list) else []:
        if not isinstance(result, dict) or (result.get("addresstype") not in _CITY_TYPES and result.get("type") not in _CITY_TYPES):
            continue
        address = result.get("address")
        if not isinstance(address, dict):
            continue
        result_city = next((address.get(key) for key in ("city", "town", "village", "municipality") if address.get(key)), "")
        if _key(result_city) != expected_city or _key(address.get("country")) != expected_country:
            continue
        try:
            latitude, longitude = float(result["lat"]), float(result["lon"])
        except (KeyError, TypeError, ValueError):
            continue
        if not (-90 <= latitude <= 90 and -180 <= longitude <= 180):
            continue
        matches.append((latitude, longitude))
    if not matches or any(_distance_km(matches[0], point) > _MAX_CITY_RESULT_SPREAD_KM for point in matches[1:]):
        return None
    # Nominatim may return several geometries for one city; preserve its best-ranked result.
    latitude, longitude = matches[0]
    return {"latitude": latitude, "longitude": longitude}


def _distance_km(first: tuple[float, float], second: tuple[float, float]) -> float:
    lat1, lon1 = map(math.radians, first)
    lat2, lon2 = map(math.radians, second)
    delta_lat, delta_lon = lat2 - lat1, lon2 - lon1
    haversine = math.sin(delta_lat / 2) ** 2 + math.cos(lat1) * math.cos(lat2) * math.sin(delta_lon / 2) ** 2
    return 6371 * 2 * math.asin(min(1, math.sqrt(haversine)))


def city_is_explicit(city: str, country: str, source_text: str) -> bool:
    """Require city and country to occur together in the source before geocoding."""
    city_key, country_key = _key(city), _key(country)
    if not city_key or not country_key:
        return False
    # Require a nearby city/country pair, not merely two unrelated mentions.
    text = _key(source_text)
    city_pattern = re.escape(city_key).replace(r"\ ", r"\s+")
    country_pattern = re.escape(country_key).replace(r"\ ", r"\s+")
    separator = r"(?:\s*[,(/–—-]\s*|\s+)"
    return bool(
        re.search(rf"\b{city_pattern}{separator}{country_pattern}\b", text)
        or re.search(rf"\b{country_pattern}{separator}{city_pattern}\b", text)
    )
