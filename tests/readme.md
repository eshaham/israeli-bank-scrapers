> Don't remove file .gitignore otherwise people might commit their credentials

1. This folder is obsolete. It was moved to `src/tests`.
2. If you already have a `.tests-config.js`, move it to `src/tests` (keep the `.js` extension — Jest loads `src/tests/.tests-config.js`). If you are starting fresh, copy `src/tests/.tests-config.tpl.js` to `src/tests/.tests-config.js` and fill in your credentials.

