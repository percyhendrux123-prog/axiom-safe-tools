# Changelog

## 0.1.1

- Second look flags links written with letters from another alphabet (for example a Cyrillic "a" in a brand name). They were reported as no warning. It judges the name a link leads to, however its dots are written, and not words in the path after it.
- Second look no longer treats punctuation after a sender address as part of the domain.
- Second look reads the first 50,000 characters of a very long paste and says so. It used to freeze the tab. Long text with no spaces is quick too.
- Photo Safe no longer says a HEIC, WebP or other file it cannot read has no hidden details.
- Photo Safe removes thumbnails carried in the JPEG header and unrecognised JPEG blocks.
- Photo Safe keeps the color setting some JPEGs need to look right, and nothing else from that block.
- Photo Safe keeps only the PNG blocks that draw the picture (not a suggested palette, which has a name), and reports data tucked after a PNG.
- Key leash reports PGP private key blocks.
- The browser spell checker is turned off on the Second look and Pause card typing boxes.
- Added SECURITY.md, tests in CI and more Known limits.
