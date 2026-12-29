// Finds the face in video frames (MediaPipe Face Landmarker, Apache 2.0). The same code runs in video.worker.js and, where workers are blocked, on the page.
/** vendor: folder of the library. Gives {find({frame, t, ms, names}) -> {t, found, shapes, names: only when asked for, m}, close()}; frame is closed afterwards. */
export async function faceFinder(vendor) {
  const { FaceLandmarker } = await import(vendor + 'vision_bundle.mjs'), lm = await FaceLandmarker.createFromOptions({ wasmLoaderPath: vendor + 'vision_wasm_internal.js', wasmBinaryPath: vendor + 'vision_wasm_internal.wasm' }, { baseOptions: { modelAssetPath: vendor + 'face_landmarker.task', delegate: 'CPU' }, runningMode: 'VIDEO', numFaces: 1, outputFaceBlendshapes: true, outputFacialTransformationMatrixes: true, minFaceDetectionConfidence: .4, minTrackingConfidence: .4 }); let last = -1;
  return {
    find(d) { last = Math.max(last + 1, d.ms); const r = lm.detectForVideo(d.frame, last); d.frame.close?.(); const s = r.faceBlendshapes?.[0]?.categories, m = r.facialTransformationMatrixes?.[0]?.data; return { t: d.t, found: !!(s && m), shapes: s && Float32Array.from(s, c => c.score), names: d.names && s ? s.map(c => c.categoryName) : null, m: m && Float32Array.from(m) }; },
    close: () => lm.close(),
  };
}
