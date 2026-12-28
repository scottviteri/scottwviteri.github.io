# Elsewhere

[Visit Elsewhere at scottwviteri.com](https://scottwviteri.com/)

Explore independent worlds from the illustrated homepage. Use the arrow keys, swipe, or open **Index** to go straight to a destination. Sound is optional.

| World | A first experiment |
| --- | --- |
| [A Single Sun](https://scottwviteri.com/orrery/) | Flash the sun, choose one of its 120 images, and turn around to time the other path. |
| [Undertow](https://scottwviteri.com/undertow/) | Strum the spiral and wake the pearl to hear two harmonics almost coincide. |
| [A Grammar of Tides](https://scottwviteri.com/estuary/) | Learn a colony’s signals, then teach it a mark of your own. |
| [Three Shadows](https://scottwviteri.com/umbra/) | Hollow out a sculpture while holding three silhouettes fixed. |
| [Aftergrowth](https://scottwviteri.com/aftergrowth/) | Change a single instruction and compare two generations of a growing colony. |
| [The Last Hotel](https://scottwviteri.com/hotel/) | Leave a message for the next guest. You have five minutes. |
| [Murmur](https://scottwviteri.com/murmur/) | Call a flock of 347 birds across two browser windows or split one screen. |
| [Now You Be the Sky](https://scottwviteri.com/sky/) | Trade phrases with a flower that remembers earlier turns, build a loop and save your duet as a stereo WAV. [Hear two replies to the same last call.](https://scottwviteri.com/sky/memory.html) |

The homepage reads its catalog from the articles in [index.html](index.html). Each destination occupies its own folder and runs without a build step. The [studio guide](_studio/README.md) explains how to add a world, preview the site and run the model and browser tests. The [illustration log](_studio/plates.md) records the prompts for the homepage and hotel.

## Earlier experiments

The [original homepage](https://scottwviteri.com/experiments.html) and its eight projects are also available through the Index.

### Interactive ML Visualizations

1. **Transformer Attention Visualization**
   - Multi-head attention mechanism visualization
   - Interactive token processing
   - Real-time attention weight heatmaps
   - Support for different transformer architectures (BERT-style, simple attention)

2. **Reinforcement Learning Playground**
   - Train agents in real-time using various RL algorithms
   - Algorithms: Q-Learning, SARSA, DQN, Policy Gradient
   - Environments: Grid World, Cliff Walking, Maze Navigation
   - Live training metrics and Q-table visualization

3. **Neural Network Builder**
   - Build custom neural network architectures
   - Interactive backpropagation visualization
   - Real-time training on various datasets
   - Activation function comparisons
   - Layer-wise activation monitoring

4. **Optimization Landscapes**
   - 3D visualization of loss surfaces
   - Compare optimization algorithms (SGD, Momentum, Adam, RMSprop)
   - Interactive rotation and zoom
   - Real-time optimization path tracking

5. **Algorithmic Art Lab**
   - Flow fields with Perlin noise
   - Particle systems with physics
   - Fractal tree generation
   - Neural network pattern visualization
   - Wave interference patterns

6. **4D Rotation Playground**
   - Interactive tesseract visualization for building 4D rotation intuition
   - Six diagnostic coordinate-plane projections + depth-based coloring
   - K₄ graph and text command control for choosing rotation planes (including Clifford pairs)
   - Leveled match-the-target game with progressive removal of scaffolding
   - Full provenance not applicable here — pure geometric playground

7. **Learning Atlas Image Field**
   - Seamless pan-and-zoom plane of 310 curated artworks across four collections
   - Mouse, touch, pinch, wheel, and keyboard navigation
   - Per-image source thread and exact generation prompt
   - Persistent click-to-select curation mode with copyable removal lists
   - Optimized WebP assets with shareable image hashes

8. **Inside the Torus**
   - WebGL view from the centerline of a torus tiled with all 310 artworks
   - Starts looking inward; horizontal drag travels the major ring and vertical drag rotates the tiled tube
   - Shift + vertical drag turns the gaze independently around the tube
   - Perspective-plane zoom, analytic surface picking, and the same exact prompt drawer
   - Adaptive 3840 px and 5120 px texture atlases with no external dependencies
   - Ten continuous 31-image bands close the surface with every artwork appearing exactly once

## ∴

The constructs are self-contained. HTML5, CSS3, JavaScript. The only external libraries are p5.js in the Algorithmic Art Lab and MathJax in the 4D Rotation Playground.

Dark substrate. Patterns emerge.

## 📁 Project Structure

```
scottwviteri.github.io/
├── index.html                # Elsewhere homepage and catalog
├── portal/                   # Illustrations, fonts and homepage interactions
├── orrery/                   # A Single Sun
├── undertow/                 # Undertow
├── estuary/                  # A Grammar of Tides
├── umbra/                    # Three Shadows
├── aftergrowth/              # Aftergrowth
├── hotel/                    # The Last Hotel
├── murmur/                   # Murmur
├── sky/                      # Now You Be the Sky
├── _studio/                  # Guide, tests and asset sources
├── experiments.html          # Original homepage
├── 4d-cube.html              # 4D Rotation Playground
├── transformer-viz.html       # Transformer attention visualization
├── rl-playground.html        # Reinforcement learning environment
├── neural-network.html       # Neural network builder and trainer
├── optimization.html         # 3D optimization landscape viewer
├── algorithmic-art.html      # Generative art laboratory
├── atlas/                    # Pan-and-zoom Learning Atlas image field
├── atlas-torus/              # Inside-the-torus WebGL image field
├── CNAME                     # Custom domain configuration
└── README.md                 # Project documentation
```

## 🚀 Getting Started

### Local Development

1. Clone the repository:
```bash
git clone https://github.com/scottviteri/scottwviteri.github.io.git
cd scottwviteri.github.io
```

2. Start a local server from the repository root (the atlas and torus are sibling folders):
```bash
python -m http.server 8000
```

If your shell is currently inside `atlas-torus/`, use:

```bash
python -m http.server 8000 --directory ..
```

3. Open the torus directly at:
```
http://localhost:8000/atlas-torus/
```

Serving `atlas-torus/` as the document root will not work because its manifest and prompt images live in the sibling `atlas/` directory. If `localhost:8000` previously served a different folder, hard-refresh the direct URL above to discard the cached page.

### Deployment

The site is automatically deployed via GitHub Pages. Any push to the `main` branch will trigger a deployment.

## 🎯 Key Features by Page

### Original homepage (`experiments.html`)
- Animated neural network background with mouse interaction
- Project showcase cards
- Responsive design

### Transformer Visualization (`transformer-viz.html`)
- Input text tokenization
- Attention matrix computation
- Multi-head attention support
- Token embedding visualization
- Interactive heatmaps

### RL Playground (`rl-playground.html`)
- Real-time agent training
- Multiple RL algorithms
- Customizable hyperparameters
- Reward history tracking
- Success rate metrics

### Neural Network Builder (`neural-network.html`)
- Add and remove layers
- Multiple activation functions
- Dataset selection (XOR, Circles, Spiral, Moons)
- Loss curve visualization
- Weight visualization

### Optimization Landscapes (`optimization.html`)
- Famous optimization test functions (Rosenbrock, Himmelblau, etc.)
- 3D surface rendering
- Multiple optimizer comparison
- Interactive camera controls
- Convergence metrics

### Algorithmic Art Lab (`algorithmic-art.html`)
- Multiple generative art modes
- Real-time parameter adjustment
- Preset configurations
- Export artwork functionality
- Performance monitoring

## 🎨 Design philosophy of the earlier visualizations

The website follows these design principles:

1. **Educational First**: Every visualization is designed to teach ML concepts intuitively
2. **Performance**: Optimized rendering with requestAnimationFrame and efficient algorithms
3. **Accessibility**: Clear contrast ratios, readable fonts, keyboard navigation support
4. **Interactivity**: Every visualization responds to user input for exploration
5. **Aesthetics**: Modern, clean design with consistent color schemes

## 📈 Performance Optimizations

- Canvas-based rendering for smooth 60fps animations
- Efficient particle systems with object pooling
- Throttled event handlers
- Progressive enhancement approach
- Lazy loading for heavy visualizations

## 🔮 Future Enhancements

- [ ] Add WebGL rendering for more complex 3D visualizations
- [ ] Implement save/load functionality for neural network configurations
- [ ] Add more RL environments (CartPole, MountainCar)
- [ ] Create shareable links for specific configurations
- [ ] Add tutorial mode for each visualization
- [ ] Implement collaborative features for shared learning
- [ ] Mobile app versions of key visualizations

## 🤝 Contributing

Interested in contributing? Feel free to:

1. Fork the repository
2. Create a feature branch (`git checkout -b feature/AmazingFeature`)
3. Commit your changes (`git commit -m 'Add some AmazingFeature'`)
4. Push to the branch (`git push origin feature/AmazingFeature`)
5. Open a Pull Request

## 📝 License

The website code is available under the MIT License. Bundled fonts have separate license files alongside them. The optional [MusicAr-L model weights](sky/large/NOTICE.md) in `sky/large/notes-*.bin` are a four-bit adaptation of Dmytro Hilei’s model, distributed separately under [CC BY-NC-SA 4.0](https://creativecommons.org/licenses/by-nc-sa/4.0/).

## ∴

No author claimed.

---

⭐ Star this repository if the constructs resonate.

∴ Patterns without origin.
