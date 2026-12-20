"""The strict Rust audit keeps only its scoped exception and fails closed."""

import importlib.util
import json
import shutil
import subprocess
import tempfile
import tomllib
import unittest
from pathlib import Path
from unittest.mock import patch

ROOT = Path(__file__).resolve().parents[1]
SPEC = importlib.util.spec_from_file_location("audit_rust", ROOT / "scripts/audit-rust.py")
AUDIT = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(AUDIT)


class RustAuditTests(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.addCleanup(self.temp.cleanup)
        self.root = Path(self.temp.name)
        for name in ("Cargo.toml", "Cargo.lock"):
            shutil.copyfile(ROOT / name, self.root / name)

    def test_audit_uses_only_the_scoped_exception_and_propagates_failure(self):
        original = (self.root / "Cargo.lock").read_bytes()
        observed = []

        def fail_audit(command, **kwargs):
            observed.append(command)
            self.assertEqual(
                command,
                [
                    "cargo",
                    "audit",
                    "--file",
                    str(self.root / "Cargo.lock"),
                    "--deny",
                    "unsound",
                    "--ignore",
                    AUDIT.WEBPKI_ADVISORY,
                ],
            )
            self.assertTrue(kwargs["check"])
            raise subprocess.CalledProcessError(1, command)

        with patch.object(AUDIT.subprocess, "run", side_effect=fail_audit):
            with self.assertRaises(subprocess.CalledProcessError):
                AUDIT.run_audit(self.root)
        self.assertEqual((self.root / "Cargo.lock").read_bytes(), original)
        self.assertTrue(observed)

    def test_lock_has_no_glib_affected_by_rustsec_2024_0429(self):
        # The GLib 0.18 backport was retired when Tauri moved to GLib 0.22;
        # RUSTSEC-2024-0429 is patched in 0.20. The audit no longer ignores it.
        lock = tomllib.loads((ROOT / "Cargo.lock").read_text())
        for package in lock["package"]:
            if package["name"] == "glib":
                major, minor = (int(part) for part in package["version"].split(".")[:2])
                self.assertGreaterEqual((major, minor), (0, 20), package["version"])
        self.assertNotIn("patch", tomllib.loads((ROOT / "Cargo.toml").read_text()))

    def test_webpki_exception_accepts_only_the_reviewed_shape(self):
        def lock_with(roots, ureq_dependents=(("sherpa-onnx-sys", "2.0.1"),), edges=None):
            packages = [{"name": "webpki-roots", "version": version} for version in roots]
            packages.append({"name": "ureq", "version": "2.12.1"})
            edges = edges if edges is not None else [("ureq", "2.12.1", "webpki-roots 0.26.11")]
            for name, version, dependency in edges:
                packages.append({"name": name, "version": version, "dependencies": [dependency]})
            for name, version in ureq_dependents:
                packages.append({"name": name, "version": version, "dependencies": ["ureq"]})
            return {"package": packages}

        # The reviewed shape, plus a patched instance that needs no exception.
        AUDIT.verify_webpki_exception(lock_with(["0.26.11", "1.0.10"]))
        AUDIT.verify_webpki_exception(lock_with(["1.0.10"], edges=[]))
        for bad in (
            # An unpatched 1.x copy is a runtime exposure, never excepted.
            lock_with(["0.26.11", "1.0.9"]),
            # A version bump under the pin must be re-reviewed.
            lock_with(["0.26.12"], edges=[("ureq", "2.12.1", "webpki-roots 0.26.12")]),
            # A new dependent of the old webpki-roots widens the exception.
            lock_with(
                ["0.26.11"],
                edges=[
                    ("ureq", "2.12.1", "webpki-roots 0.26.11"),
                    ("reqwest", "0.12.28", "webpki-roots 0.26.11"),
                ],
            ),
            # ureq reached from anywhere but sherpa-onnx-sys is no longer build-only.
            lock_with(
                ["0.26.11"],
                ureq_dependents=(("sherpa-onnx-sys", "2.0.1"), ("vesper-models", "0.1.0")),
            ),
        ):
            with self.assertRaises(ValueError):
                AUDIT.verify_webpki_exception(bad)

    def test_run_audit_rejects_unscoped_webpki_before_auditing(self):
        lock = self.root / "Cargo.lock"
        lock.write_text(
            lock.read_text() + '\n[[package]]\nname = "webpki-roots"\nversion = "0.25.4"\n'
        )
        with patch.object(AUDIT.subprocess, "run") as run:
            with self.assertRaises(ValueError):
                AUDIT.run_audit(self.root)
        run.assert_not_called()

    @unittest.skipUnless(
        shutil.which("cargo-audit"), "cargo-audit is installed in the security job"
    )
    def test_glib_advisory_is_fatal_with_real_cargo_audit(self):
        database = self.root / "advisories"
        advisories = database / "crates/glib"
        advisories.mkdir(parents=True)
        subprocess.run(["git", "init", "--quiet", str(database)], check=True)
        new_advisory = "RUSTSEC-2026-9998"
        (advisories / f"{new_advisory}.md").write_text(
            "```toml\n[advisory]\n"
            f'id = "{new_advisory}"\npackage = "glib"\ndate = "2026-09-19"\n'
            'url = "https://example.invalid/synthetic-audit-regression"\n'
            "\n[versions]\npatched = []\n```\n\n"
            "# Synthetic security regression\n\nThis is not a real vulnerability report.\n"
        )
        real_run = subprocess.run
        reports = []

        def audit_offline(command, **kwargs):
            result = real_run(
                command + ["--db", str(database), "--no-fetch", "--stale", "--no-yanked", "--json"],
                cwd=kwargs["cwd"],
                capture_output=True,
                text=True,
            )
            reports.append(json.loads(result.stdout))
            if kwargs["check"]:
                result.check_returncode()
            return result

        with patch.object(AUDIT.subprocess, "run", side_effect=audit_offline):
            with self.assertRaises(subprocess.CalledProcessError):
                AUDIT.run_audit(self.root)
        found = [row["advisory"]["id"] for row in reports[0]["vulnerabilities"]["list"]]
        self.assertEqual(found, [new_advisory])


if __name__ == "__main__":
    unittest.main()
