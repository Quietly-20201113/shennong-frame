---
'@shennong/plugins': minor
---

Add the independent office entrypoint for neutral A4 DOCX generation with paragraphs, fixed tables, spans, binary PNG/JPEG validation and cancellation guards. Expose parseWordImage for decoded dimensions through the same raster validation engine without URLs or network behavior. Keep the root and legacy plugin exports unchanged and load docx only when generating a document.
