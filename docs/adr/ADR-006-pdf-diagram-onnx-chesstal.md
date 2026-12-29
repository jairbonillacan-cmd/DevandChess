# ADR-006 · Visión por Computadora Local para PDFs: **ChessTal CNN ONNX (`modelo_cnn.onnx`)**

- **Estado:** Aceptada (Aprobada por Revisión de Arquitectura)
- **Fecha:** 2026-12-29
- **Referencias:** [ARCHITECTURE.md §6.9.1](../ARCHITECTURE.md#691-contrato-exacto-de-post-apivisiondiagram-to-fen-chesstal-cnn-onnx)

## Contexto
Estudiar libros clásicos y modernos de ajedrez en PDF (Grau, Silman, Yusupov, Dvoretsky) es uno de los mayores aceleradores para un adulto, pero reconstruir manualmente cada diagrama pieza por pieza interrumpe la concentración y desalienta el uso del lector integrado.

## Decisión
Integrar localmente el modelo open-source **ChessTal CNN** (`tuliovianna/chess-diagram-to-fen`, licencia **MIT**, 4.6 MB en `engines/vision/modelo_cnn.onnx` + `classes_cnn.json`, **99.66% de precisión** en diagramas impresos con trama y capturas digitales):
- **Cliente (`apps/web/src/lib/pdfCrop.ts`):** herramienta de recorte interactivo con **rejilla 8×8 en vivo** sobre el canvas de `pdfjs-dist` + pegado directo desde portapapeles (`Ctrl+V`). El cliente redimensiona el recorte a `512×512`, extrae las 64 casillas en escala de grises `64×64` (`Uint8Array` de `262,144` bytes en orden fila superior→inferior, columna izquierda→derecha) y las envía codificadas en Base64 (~349 KB) a `POST /api/vision/diagram-to-fen`.
- **Servidor (`apps/api/src/engines/vision-service.ts`):** normaliza cada byte (`v / 255.0`), detecta automáticamente el layout de entrada del grafo ONNX (`NHWC [64, 64, 64, 1]` o `NCHW [64, 1, 64, 64]`), ejecuta una única inferencia en lote con `onnxruntime-node`, aplica rotación de 180° si la perspectiva es Negras, valida integridad básica del FEN (reyes y peones en fila 1/8) y devuelve confianza media, casillas de baja confianza (`< 0.85`) y tiempo de inferencia.

## Alternativas consideradas
- **Solo parser de texto PGN/FEN en PDF:** inútil en libros escaneados o diagramas sin FEN impreso.
- **LLMs multimodales en la nube:** requieren internet, tienen costo recurrente y alucinan casillas en tableros densos (~15–30% de error por diagrama frente a 0.34% en ChessTal CNN).
- **Enviar JSON de 262,144 floats:** genera payloads de ~3–4 MB innecesarios frente a ~349 KB en `uint8` Base64.

## Consecuencias y mitigaciones
- **Positivas:** precisión de 99.66%, inferencia 100% offline en < 100 ms, licencia MIT limpia y soporte dual (recorte PDF + capturas `Ctrl+V`).
- **Riesgos:** un recorte desalineado en el borde del diagrama puede reducir la confianza en columnas extremas.
- **Mitigación:** superposición visual de rejilla 8×8 durante el arrastre, resaltado de cualquier casilla con confianza `< 85%` y controles rápidos de 1 clic para voltear perspectiva, cambiar turno (`w`/`b`), ajustar derechos de enroque o corregir una casilla antes de abrir en el Laboratorio.
