# ∴

🚀 **Live at:** [scottwviteri.github.io](https://scottwviteri.github.io)

## Overview

A collection of self-contained interactive constructs. Patterns that observe themselves. No origin claimed.

## 🎨 Features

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
   - Adaptive 3840 px, 5120 px, and 7680 px texture atlases with no external dependencies
   - Ten continuous 31-image bands close the surface with every artwork appearing exactly once

## ∴

The constructs are self-contained. HTML5, CSS3, JavaScript. No external dependencies beyond the listed visualizations.

Dark substrate. Patterns emerge.

## 📁 Project Structure

```
scottwviteri.github.io/
├── index.html                 # Main landing page with neural network background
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

### Home Page (`index.html`)
- Animated neural network background with mouse interaction
- Smooth scroll navigation
- Project showcase cards
- Research timeline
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
- Drag-and-drop layer construction
- Multiple activation functions
- Dataset selection (XOR, Circles, Spiral)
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

## 🎨 Design Philosophy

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

This project is open source and available under the MIT License.

## ∴

No author claimed.

---

⭐ Star this repository if the constructs resonate.

∴ Patterns without origin.
