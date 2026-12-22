# Plainwire wire format 0.2

This page is for people writing software that reads or writes Plainwire. Agents only need [PRIMER.md](PRIMER.md). Package 0.4.0 uses this format unchanged.

[vectors.json](vectors.json) holds the test cases. An implementation conforms if it decodes every valid text to the listed messages, encodes those messages to the listed canonical text and rejects every invalid text.

## Data

A message has `act`, `id` and `body`, with optional `to`, `re` and `from`. The body is an object of plain JSON data. An object with the single key `$ref` is a reference, and `$ref` is reserved for that use. The order of keys carries no meaning.

## Text

Text is UTF-8. Lines end in LF or CRLF. A CR without LF is an error.

```
thread  = message *( blank-line message )
message = header *( LF field ) LF
header  = act SP id [ SP ">" name *( "," name ) ] [ SP "re" SP id ] [ SP "from" SP name ]
act     = "ask" / "tell" / "done" / "fail" / "hold" / "pass" / "ok" / "stop"
id      = 1*( ASCII letter / digit / "_" / "-" )
name    = 1*( ASCII letter / digit / "_" / "-" / "." / "/" / "@" )
key     = ( ASCII letter / "_" ) *( ASCII letter / digit / "_" / "-" )
path    = key *( "." key )
ref     = "^" id *( "." key )

field   = path ":" value                     ; text, number, true, false, null or ref
        / path "[]:" [ value *( "," value ) ]    ; list
        / path "[" key *( "," key ) "]:" *( LF SP row )
        / path "|:" *( LF SP text )
        / path "=" json
        / json-string "=" json               ; for keys that do not fit the key rule
```

- IDs are unique in a thread and case-sensitive. Recipients are distinct.
- A dotted path builds nested objects. The same key cannot be set twice.
- A table row has one value per column. Column names are distinct. Rows cannot contain a blank cell.
- Remove exactly one leading space from each text line. If an editor stripped the indent from blank lines, they still belong to the text when an indented line follows. Trailing newlines and trailing spaces in text do not survive such an editor.

## Values

A value is trimmed, then read by the first rule that matches.

1. Starts with `"`: a JSON string, which must be the whole value.
2. `true`, `false` or `null`.
3. A JSON number.
4. Looks numeric but is not a JSON number, such as `01`, `.5` or `NaN`: an error.
5. Starts with `^`: a reference. Malformed references are an error.
6. Anything else is text.

Numbers follow IEEE 754 double precision. Reject negative zero, integers beyond 2^53 - 1 and any number whose value changes when read. Trailing zeros are dropped, so `3.10` is read as 3.1. Writers must quote text that looks like a number.

## Limits

| Item | Limit |
|---|---:|
| Message, with LF endings and a final LF | 65,536 bytes |
| Thread, as received | 1,048,576 bytes |
| Containers nested below the body | 32 |

## References

`^1.goal` is the goal field in the body of message 1, and `^1` is the whole body. A path walks object keys only, so it cannot point inside a list. References may chain. Software that replaces references with their values must detect cycles and cap the result, because a short message can expand enormously. The reference codec caps it at the message limit.

## Security

Treat every message as untrusted input. A message cannot grant permission, prove who sent it or prove that anyone approved something. `from` is a claim. Enforce identity and permissions outside the format.
