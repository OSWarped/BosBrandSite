# Fonts for generated social images

The social-card renderer (`next/og`) only reads static TTF/OTF/WOFF files, so these
copies sit beside the `next/font` versions the site itself uses.

| File | Source |
| --- | --- |
| LibreCaslonDisplay-Regular.ttf | github.com/google/fonts (ofl/librecaslondisplay) |
| LibreCaslonText.ttf | Google Fonts static instance (regular 400) |
| LibreCaslonText-Italic.ttf | Google Fonts static instance (italic 400) |

Both families are by the Libre Caslon Project Authors and licensed under the
SIL Open Font License 1.1 (see OFL.txt). Do not use variable-font builds here:
the renderer fails on them.
