# Речь в телефоне: распознавание и озвучка

Звук обрабатывается на устройстве и никуда не отправляется.

| Файлы | Источник | Лицензия |
|---|---|---|
| `engine.*`, `sherpa-onnx-asr.js` | [k2-fsa/sherpa-onnx](https://github.com/k2-fsa/sherpa-onnx) 1.12.20, сборка для браузера; из `engine.js` убран загрузчик английской модели | Apache 2.0 |
| `ru/` | [vosk-model-small-streaming-ru](https://huggingface.co/alphacep/vosk-model-small-streaming-ru), Alpha Cephei, сборка `sherpa-onnx-streaming-zipformer-small-ru-vosk-int8-2025-08-16`, без изменений | Apache 2.0 |
| `fr/` | [Kroko-ASR](https://huggingface.co/Banafo/Kroko-ASR), Banafo, сборка `sherpa-onnx-streaming-zipformer-fr-kroko-2025-08-06`, без изменений | [CC BY-SA](https://creativecommons.org/licenses/by-sa/4.0/) |
| `say-engine.js`, `say/engine.wasm`, `sherpa-onnx-tts.js` | sherpa-onnx 1.12.20; сборка для браузера, из `say-engine.js` убран загрузчик немецкой модели, из `sherpa-onnx-tts.js` убран вывод в консоль | Apache 2.0 |
| `say/fr/model.onnx`, `tokens.txt` | [Piper](https://github.com/rhasspy/piper), голос siwis, сборка `vits-piper-fr_FR-siwis-medium-int8`; запись [SIWIS](https://datashare.ed.ac.uk/handle/10283/2353) | CC BY 4.0 |
| `say/ru/model.onnx`, `tokens.txt` | Piper, голос dmitri, сборка `vits-piper-ru_RU-dmitri-medium-int8` | CC0 |
| `say/*.bin`, `say/*/dict.bin`, `say/*/lang.bin` | данные [eSpeak NG](https://github.com/espeak-ng/espeak-ng), файлы переименованы | GPL 3.0 |
