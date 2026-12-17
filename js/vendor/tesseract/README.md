Распознавание текста фото чека на самом телефоне (scan.js) — фото никуда не отправляется.

- tesseract.min.js, worker.min.js — tesseract.js 7.0.0 (Apache License 2.0), https://github.com/naptha/tesseract.js
- tesseract-core-lstm.wasm.js, tesseract-core-simd-lstm.wasm.js — tesseract.js-core 7.0.0 (Apache License 2.0), только LSTM-сборки (обычная, SIMD, relaxed SIMD)
- lang/srp_latn.traineddata.gz, lang/srp.traineddata.gz — @tesseract.js-data 1.0.0, 4.0.0_best_int (данные Tesseract, Apache License 2.0)

Загружаются только при первом распознавании фото; данные языков потом хранятся на телефоне (IndexedDB).
