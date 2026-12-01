LEXILAB -
The Interactive Mini Compiler (Theory of Computation)
================================================================================

LexiLab is an end-to-end browser-based mini compiler designed to visualize formal language theory, Deterministic Finite Automata (DFA), Context-Free Grammars (CFG), Pushdown Automata (PDA), and recursive-descent parsing in real time.

Our mission is to transform abstract automata theory concepts into an interactive, hands-on developer IDE where users can write, analyze, debug, and compile custom programming language code.

--------------------------------------------------------------------------------
PROBLEM STATEMENT
--------------------------------------------------------------------------------

Students and developers often struggle to bridge the gap between theoretical automata models and how real compilers tokenize, validate, and structure source code.

Traditional learning and basic compiler tools are:
- Abstract and difficult to visualize step-by-step
- Lacking real-time state transition feedback for lexical recognition
- Cryptic when reporting syntax or balanced-delimiter errors
- Disconnected from formal Chomsky Hierarchy classifications

--------------------------------------------------------------------------------
SOLUTION
--------------------------------------------------------------------------------

LexiLab provides an interactive, zero-backend web IDE where users write programs in a custom programming language and instantly inspect every compilation stage.

The platform helps users by:
- Tokenizing source characters through a live 5-state Lexical DFA
- Visualizing character-by-character state transitions on an animated tape
- Validating nested blocks and balanced delimiters via a 3D LIFO PDA Stack
- Generating leftmost derivations and hierarchical SVG parse trees
- Diagnosing lexical and syntax bugs with plain-English fixes via Error Doctor
- Offering an interactive Compiler Challenge Mode to practice bug detection

--------------------------------------------------------------------------------
FEATURES
--------------------------------------------------------------------------------

- Smart Code Editor with Live Syntax Highlighting and Line Numbers
- Real-Time DFA Lexical Analyzer (Type-3 Regular Language Engine)
- Animated DFA State Diagram with Traveling Transition Orb and Live Tape
- 3D LIFO Pushdown Automaton (PDA) Stack Simulator with Step Controls
- Recursive-Descent Context-Free Grammar (CFG) Parser
- Leftmost Derivation Tracer and Chomsky Hierarchy Mapping
- Interactive Zoomable SVG Parse Tree Visualizer
- Smart Error Doctor with Line-Level Diagnosis and Fix Suggestions
- Compiler Challenge Mode for Interactive Debugging Practice
- One-Click Compilation Report Export (.txt)

--------------------------------------------------------------------------------
TECH STACK
--------------------------------------------------------------------------------

Frontend:
- HTML5 (Semantic IDE Dashboard Architecture)
- CSS3 (Custom Dark & Baby-Pink Theme, CSS Grid, Keyframe Animations)
- Vanilla JavaScript (ES6+ Zero-Dependency Runtime)

Graphics & Visualization:
- Scalable Vector Graphics (SVG) with SMIL Motion Animation
- Dynamic Tree Layout and Bezier Branch Rendering

Theory of Computation Engine:
- 5-State Deterministic Finite Automaton (DFA) Tokenizer
- 7-Tuple Pushdown Automaton (PDA) Stack Tracker
- LL(1) Recursive-Descent Context-Free Grammar Parser

--------------------------------------------------------------------------------
PROJECT STRUCTURE
--------------------------------------------------------------------------------

```plaintext
LexiLab-mini-compiler-using-TOC/
├── index.html                  # Main IDE layout, DFA/PDA/Parse Tree SVG canvases & Challenge Mode
├── style.css                   # Dark & baby-pink theme, 3D stack frames, syntax overlay & animations
├── app.js                      # Core compiler engine (DFA lexer, CFG parser, PDA tracker & UI)
│   ├── Module 1: Editor Sync   # Live regex syntax highlighting, line numbers & cyclomatic complexity
│   ├── Module 2: DFA Lexer     # 5-state finite automaton (q0, q_id, q_num, q_op, q_err) & character tape
│   ├── Module 3: CFG & PDA     # Recursive-descent parser, 7-tuple LIFO stack tracker & leftmost derivation
│   ├── Module 4: Tree Engine   # Dynamic hierarchical SVG layout & Bezier parse tree renderer
│   └── Module 5: Diagnostics   # Smart Error Doctor, Compiler Challenge Mode & .txt report exporter
└── README.md                   # Project documentation, formal automata tuples & architecture specs
```

--------------------------------------------------------------------------------
WORKFLOW
--------------------------------------------------------------------------------
```
User / Developer
       │
       ▼
Write Code or Load Sample Template in Smart Editor
       │
       ▼
Live Syntax Highlighter & Complexity Analyzer
       │
       ▼
Lexical Analyzer (Type-3 Regular DFA: q0 → q_id | q_num | q_op)
       │
       ├──► [Invalid Symbol ∉ Σ] ──► Trap State (q_err) ──► Error Doctor (Lexical Fix)
       │
       ▼
Syntax Analyzer (Type-2 Context-Free Grammar & 3D PDA Stack)
       │
       ├──► [Grammar / Stack Mismatch] ────────────────────► Error Doctor (Syntax Fix)
       │
       ▼
Valid Derivation Confirmed (PDA Stack Reduced to Z0)
       │
       ▼
Interactive SVG Parse Tree, Leftmost Derivation & Exportable Report
```
--------------------------------------------------------------------------------
PROJECT GOALS
--------------------------------------------------------------------------------

- Demonstrate practical applications of DFA, Regular Expressions, CFG, and PDA
- Provide instant visual feedback for both valid programs and syntax/lexical traps
- Support variable declarations, arithmetic precedence, conditionals, nested loops, and functions
- Deliver a lightweight, zero-setup compiler studio runnable directly in any browser

--------------------------------------------------------------------------------
PROJECT STATUS
--------------------------------------------------------------------------------

Current Phase: Complete Hackathon Prototype (v1.0)
All core lexical, syntactic, automata visualization, error diagnosis, and challenge features are live and deployed on GitHub Pages.

--------------------------------------------------------------------------------
FUTURE SCOPE
--------------------------------------------------------------------------------

- Three-Address Code (TAC) intermediate representation generator
- Live symbol table with variable type-checking and scope resolution
- Step-by-step code execution interpreter with variable memory watch
- Custom user-editable CFG grammar rules and DFA transition tables
- Exportable SVG/PNG parse tree diagrams

--------------------------------------------------------------------------------
VISION
--------------------------------------------------------------------------------

Write. Analyze. Understand. Compile.

LexiLab is built to make compiler design and Theory of Computation intuitive, visual, and engaging. By uniting formal mathematical automata with modern IDE ergonomics, the project strives to:

- Demystify Compiler Construction: Make lexical scanning, stack-based parsing, and parse tree derivation transparent at every single step.
- Turn Errors into Learning Moments: Replace opaque compiler crashes with clear, actionable diagnostics through Error Doctor.
- Inspire Systems Engineering: Equip students with a concrete foundation in formal languages that scales toward building production compilers and interpreters.
