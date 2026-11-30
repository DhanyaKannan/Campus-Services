const fs = require('fs');
const path = require('path');
const dotenv = require('dotenv');
const HtmlWebpackPlugin = require('html-webpack-plugin');
const MiniCssExtractPlugin = require('mini-css-extract-plugin');
const webpack = require('webpack');

function loadAllowedEnv() {
  const envPath = path.resolve(__dirname, '.env');
  const fileEnv = fs.existsSync(envPath) ? dotenv.parse(fs.readFileSync(envPath)) : {};

  // Strict allow-list: expose ONLY API_URL to client bundle
  const apiUrl = process.env.API_URL || fileEnv.API_URL || 'http://localhost:5000/api';

  return {
    API_URL: apiUrl,
  };
}

module.exports = (_env, argv) => {
  const isProd = argv.mode === 'production';
  const clientEnv = loadAllowedEnv();

  return {
    entry: path.resolve(__dirname, 'src/index.js'),
    output: {
      path: path.resolve(__dirname, 'dist'),
      filename: isProd ? 'js/[name].[contenthash:8].js' : 'js/[name].js',
      publicPath: '/',
      clean: true,
    },
    resolve: {
      extensions: ['.js', '.jsx'],
    },
    module: {
      rules: [
        {
          test: /\.(js|jsx)$/,
          exclude: /node_modules/,
          use: 'babel-loader',
        },
        {
          test: /\.css$/,
          use: [
            isProd ? MiniCssExtractPlugin.loader : 'style-loader',
            'css-loader',
            'postcss-loader',
          ],
        },
      ],
    },
    plugins: [
      new HtmlWebpackPlugin({
        template: path.resolve(__dirname, 'public/index.html'),
      }),
      new webpack.DefinePlugin({
        'process.env.API_URL': JSON.stringify(clientEnv.API_URL),
      }),
      ...(isProd
        ? [
            new MiniCssExtractPlugin({
              filename: 'css/[name].[contenthash:8].css',
            }),
          ]
        : []),
    ],
    devtool: isProd ? 'source-map' : 'eval-cheap-module-source-map',
    stats: 'errors-warnings',
    infrastructureLogging: {
      level: 'error',
    },
    optimization: {
      splitChunks: {
        chunks: 'all',
        cacheGroups: {
          vendors: {
            test: /[\\/]node_modules[\\/]/,
            name: 'vendors',
            chunks: 'all',
          },
        },
      },
    },
    performance: {
      hints: isProd ? 'warning' : false,
      maxAssetSize: 512000,
      maxEntrypointSize: 700000,
    },
    devServer: {
      port: 3000,
      hot: true,
      historyApiFallback: true,
      client: {
        overlay: true,
        logging: 'error',
      },
      onListening(devServer) {
        if (!devServer) return;
        const { port } = devServer.server.address();
        // eslint-disable-next-line no-console
        console.log(`Campus Services Frontend running at http://localhost:${port}`);
      },
    },
  };
};
