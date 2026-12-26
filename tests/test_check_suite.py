import re
import unittest
from pathlib import Path
from unittest.mock import patch

from tools import check_suite as suite


class HealthChecks(unittest.TestCase):
    def test_inventory_matches_deployed_portal(self):
        app = (Path(__file__).resolve().parents[1] / "app.js").read_text(encoding="utf8")
        configured = dict(re.findall(r'(\w+): "(https://[^"]+/health)"', app))
        expected = {k: "https://" + (s[0] + "." if s[0] else "") + suite.DOMAIN + "/health"
                    for k, s in suite.SITES.items()}
        self.assertEqual(configured, expected)

    def test_failed_dependency_is_not_healthy(self):
        for name, payload in [
            ("vision", {"status": "unavailable"}),
            ("tem", {"data": {"status": "ok", "model": {"loaded": False}}}),
            ("bet", {"ok": True, "model_status": {"mwcnt_bet": {"status": "error"}}}),
        ]:
            with self.assertRaises(ValueError):
                suite.check_health(name, payload)

    def test_missing_or_cross_origin_script_stops_at_html(self):
        for source in ["/wrong.js", "https://example.org/app.js"]:
            html = f'<title>OptCNT</title><script src="{source}"></script></html>'
            with patch.object(suite, "read", return_value=html) as read:
                with self.assertRaisesRegex(ValueError, "missing entry script"):
                    suite.check_page("local.test", "/", "OptCNT", "app.js", True)
                self.assertEqual(read.call_count, 1)

    def test_missing_analysis_bundle_is_detected_even_when_the_shell_loads(self):
        html = '<title>UV Spectrum</title><script src="core.js?v=1"></script></html>'
        with patch.object(suite, "read", side_effect=[html, "const core = true"]):
            with self.assertRaisesRegex(ValueError, "spectral-fit"):
                suite.check_page("local.test", "/", "UV Spectrum", "core.js", True, ("spectral-fit.js",))

    @patch.object(suite.time, "sleep")
    def test_retry_is_bounded_and_one_failure_does_not_hide_others(self, _sleep):
        with patch.object(suite, "check", side_effect=[TimeoutError(), None]) as check:
            self.assertTrue(suite.probe("opt", True)[0])
            self.assertEqual(check.call_count, 2)
        with patch.object(suite, "check", side_effect=TimeoutError()) as check:
            self.assertFalse(suite.probe("opt", True)[0])
            self.assertEqual(check.call_count, 2)
