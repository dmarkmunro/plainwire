"""Run: python3 python/test_plainwire.py"""
import json
import pathlib
import unittest

import plainwire as p

VECTORS = json.loads((pathlib.Path(__file__).parent.parent / "vectors.json").read_text(encoding="utf-8"))


class Plainwire(unittest.TestCase):
    def test_valid_vectors(self):
        for v in VECTORS["valid"]:
            with self.subTest(v["name"]):
                self.assertEqual(json.dumps(p.decode(v["text"]), sort_keys=True), json.dumps(v["messages"], sort_keys=True))
                self.assertEqual(p.encode(v["messages"]), v["canonical"])

    def test_invalid_vectors(self):
        for v in VECTORS["invalid"]:
            with self.subTest(v["name"]), self.assertRaises(p.PlainwireError):
                p.decode(v["text"])

    def test_python_only_values(self):
        cycle = {}
        cycle["x"] = cycle
        for body in (cycle, {"x": (1, 2)}, {"x": {1}}, {"x": b"a"}, {1: "x"}, {"x": float("nan")}, {"x": -0.0}, {"x": 2 ** 53}):
            with self.subTest(body=type(body)), self.assertRaises(p.PlainwireError):
                p.encode({"act": "tell", "id": "1", "body": body})
        self.assertEqual(p.encode({"act": "tell", "id": "1", "body": {"x": 5.0, "y": True}}), "tell 1\nx: 5\ny: true\n")

    def test_huge_digit_strings_are_rejected(self):
        for n in ("9" * 5000, "1e" + "9" * 5000, "0." + "1" * 5000):
            with self.assertRaises(p.PlainwireError):
                p.decode("tell 1\nx: " + n)
            with self.assertRaises(p.PlainwireError):
                p.decode('tell 1\nx={"a":' + n + "}")

    def test_read_keeps_good_messages(self):
        r = p.read("Sure:\n```\ndone 2 re 1\nfix: x\n\ntell 3\n- a\n```")
        self.assertEqual((r["ok"], [m["id"] for m in r["messages"]], r["errors"][0]["line"]), (False, ["2"], 7))
        self.assertIn("Line 7", r["retry"])

    def test_links(self):
        t = p.decode("ask 1\ng: hi\n\nok 2 re 1\nx: ^1.g")
        self.assertEqual(p.check(t), [])
        self.assertEqual(p.expand(t[1], t)["body"], {"x": "hi"})
        self.assertEqual(p.resolve({"$ref": "2.x"}, t), "hi")


if __name__ == "__main__":
    unittest.main()
