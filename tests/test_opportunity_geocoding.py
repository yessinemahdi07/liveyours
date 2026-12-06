import json
import unittest
from unittest.mock import Mock, patch

from liveyours.opportunity_geocoding import geocode_explicit_city


class OpportunityGeocodingTests(unittest.TestCase):
    @patch("liveyours.opportunity_geocoding.requests.get")
    def test_known_danish_city_centres_are_resolved_without_network_access(self, get):
        self.assertEqual(geocode_explicit_city("Copenhagen", "Denmark"), {
            "latitude": 55.6867243, "longitude": 12.5700724,
        })
        self.assertEqual(geocode_explicit_city("Kgs. Lyngby", "Denmark"), {
            "latitude": 55.7718649, "longitude": 12.5051413,
        })
        get.assert_not_called()

    @patch("liveyours.opportunity_geocoding.known_city_coordinates", return_value=None)
    @patch("liveyours.opportunity_geocoding.requests.get")
    def test_accepts_verified_danish_city_exonyms_from_the_city_geocoder(self, get, _known):
        cases = (
            ("Copenhagen", "København", 55.6867243, 12.5700724),
            ("Kgs. Lyngby", "Kongens Lyngby", 55.7718649, 12.5051413),
        )
        for requested, returned, latitude, longitude in cases:
            with self.subTest(requested=requested):
                response = Mock(status_code=200)
                response.iter_content.return_value = [json.dumps([{
                    "lat": str(latitude), "lon": str(longitude), "type": "city",
                    "address": {"city": returned, "country": "Denmark"},
                }]).encode()]
                get.return_value = response
                self.assertEqual(geocode_explicit_city(requested, "Denmark"), {
                    "latitude": latitude, "longitude": longitude,
                })

    @patch("liveyours.opportunity_geocoding.requests.get")
    def test_returns_coordinates_only_for_matching_city_and_country(self, get):
        response = Mock(status_code=200)
        response.iter_content.return_value = [b'[{"lat":"48.8566","lon":"2.3522","type":"city","address":{"city":"Paris","country":"France"}}]']
        get.return_value = response

        self.assertEqual(geocode_explicit_city("Paris", "France"), {
            "latitude": 48.8566, "longitude": 2.3522,
        })
        self.assertEqual(get.call_args.kwargs["timeout"], (3, 5))
        self.assertFalse(get.call_args.kwargs["allow_redirects"])
        self.assertTrue(get.call_args.kwargs["stream"])

    @patch("liveyours.opportunity_geocoding.requests.get")
    def test_rejects_mismatched_or_ambiguous_city_results(self, get):
        response = Mock(status_code=200)
        response.iter_content.return_value = [b'[{"lat":"40.7","lon":"-74.0","type":"city","address":{"city":"New York","country":"United States"}}]']
        get.return_value = response
        self.assertIsNone(geocode_explicit_city("Paris", "France"))

        response.iter_content.return_value = [b'[{"lat":"48.8","lon":"2.3","type":"city","address":{"city":"Paris","country":"France"}},{"lat":"33.6","lon":"130.4","type":"city","address":{"city":"Paris","country":"France"}}]']
        self.assertIsNone(geocode_explicit_city("Paris", "France"))

    @patch("liveyours.opportunity_geocoding.requests.get")
    def test_rejects_results_without_city_level_match_or_valid_coordinates(self, get):
        response = Mock(status_code=200)
        response.iter_content.return_value = [b'[{"lat":"91","lon":"2","type":"administrative","address":{"city":"Paris","country":"France"}}]']
        get.return_value = response
        self.assertIsNone(geocode_explicit_city("Paris", "France"))

    @patch("liveyours.opportunity_geocoding.requests.get")
    def test_accepts_city_address_classification_and_close_geometries_for_one_city(self, get):
        response = Mock(status_code=200)
        response.iter_content.return_value = [b'[{"lat":"48.8535","lon":"2.3484","type":"administrative","addresstype":"city","address":{"city":"Paris","country":"France"}},{"lat":"48.8589","lon":"2.3200","type":"administrative","addresstype":"city","address":{"city":"Paris","country":"France"}}]']
        get.return_value = response
        self.assertEqual(geocode_explicit_city("Paris", "France"), {"latitude": 48.8535, "longitude": 2.3484})


if __name__ == "__main__":
    unittest.main()
