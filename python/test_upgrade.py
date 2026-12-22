import unittest
import plainwire as pw
import subprocess
import json


class Upgrade(unittest.TestCase):
    def test_interop(self):
        rows = [dict(act="tell", id=str(i), to=[str(i % 3)],
                     body=dict(text="🎯"*8, note="line\n"*12, seq=i)) for i in range(120)]
        packed = pw.compact(rows)
        self.assertEqual(packed[:3], rows[:3])
        self.assertEqual(packed[3]["body"]["text"], {"$ref": "0.text"})
        wire = subprocess.check_output(["node", "cli.mjs", "compact"], input=json.dumps(rows).encode())
        self.assertEqual(wire.decode(), pw.encode(packed))
        thread = pw.prepare(pw.decode(wire.decode()))
        self.assertEqual([thread.expand(m) for m in packed], rows)
        self.assertEqual(thread.resolve({"$ref": "3.text"}), "🎯"*8)
        with self.assertRaises(ValueError):
            pw.compact(packed)
        with self.assertRaises(ValueError):
            pw.prepare(rows + rows)

    def test_wire_limit(self):
        rows = pw.decode("tell a\nx: " + json.dumps("\t"*18000) + "\n\ntell b\nx: ^a.x\ny: ^a.x")
        with self.assertRaises(ValueError):
            pw.prepare(rows).expand(rows[1])


if __name__ == "__main__":
    unittest.main()
