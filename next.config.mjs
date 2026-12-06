/** @type {import('next').NextConfig} */
const nextConfig = {
  outputFileTracingIncludes: {
    '/api/extract': [
      './node_modules/tesseract.js/src/**/*',
      './node_modules/tesseract.js-core/**/*',
      './node_modules/regenerator-runtime/**/*',
      './node_modules/is-url/**/*',
      './node_modules/wasm-feature-detect/**/*',
      './node_modules/bmp-js/**/*',
      './node_modules/@tesseract.js-data/chi_sim/4.0.0/chi_sim.traineddata.gz',
      './node_modules/@tesseract.js-data/eng/4.0.0/eng.traineddata.gz',
    ],
  },
};

export default nextConfig;
