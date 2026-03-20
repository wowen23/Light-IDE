module.exports = {
  /**
   * This is the main entry point for your application, it's the first file
   * that runs in the main process.
   */
  entry: './src/main.js',
  // Put your normal webpack config below here
  module: {
    rules: require('./webpack.rules'),
  },
  // node-pty is a native module and must not be bundled
  externals: {
    'node-pty': 'commonjs node-pty',
  },
};
