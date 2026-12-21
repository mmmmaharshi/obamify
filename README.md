[(try it here)](https://obamify.com/)
# obamify
revolutionary new technology that turns any image into modi

![example](example.gif)

Pure TypeScript rewrite of the original Rust/WebAssembly app, built with [Bun](https://bun.sh). The image generation algorithms (population/crop resizing, genetic search, optimal assignment, morph simulation, NeuQuant palette, and WebGL2 JFA renderer) are ported pixel-for-pixel. Once the morph animation settles, it blends into the exact photo-perfect target image.

# How to use

**Use the ui at the top of the window to control the animation, choose between saved transformations, and generate new ones.** You can change the source image and target image, and choose how they are cropped to a square (tip: if both the images are faces, try making the eyes overlap). You can also change these advanced settings:

| Setting               | Description                                                                                     |
|-----------------------|-------------------------------------------------------------------------------------------------|
| resolution            | How many cells the images will be divided into. Higher resolution will capture more high frequency details. |
| proximity importance  | How much the algorithm changes the original image to make it look like the target image. Increase this if you want a more subtle transformation. |
| algorithm             | The algorithm used to calculate the assignment of each pixel. Optimal will find the mathematically optimal solution, but is extremely slow for high resolutions. |

# Installations

### Building and running from source

1. Install [Bun](https://bun.sh/docs/installation)
2. Run `bun install`
3. Run `bun run dev` and open the local URL it prints (or `bun run build` for a production build in `dist/`)

### Tests

Run `bun test` to verify the pixel-exact algorithm ports against reference outputs.

# Contributing

Please open an issue or a pull request if you have any suggestions or find any bugs :)

# How it works

magic
