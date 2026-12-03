// src/controllers/aiController.js
// ─────────────────────────────────────────────────────────────────
//  The core logic. Calls Google Gemini 3.8 Flash (with 3.6 Flash fallback) and returns structured JSON
//  for the visual animation engine.
// ─────────────────────────────────────────────────────────────────

const { GoogleGenAI } = require('@google/genai');
const { guidance: tabletopGuidance } = require('./tabletopLessons');
const { readScenario, buildVisualLesson } = require('./visualLessons');

// Fast, verified model pipeline with 8.5s per-model failover timeouts.
// Order:
// 1. gemini-3.5-flash-lite: Fastest primary (~4.4s average generation time)
// 2. gemini-flash-lite-latest: High-speed stable fallback
// 3. gemini-3-flash-preview: Resilient safety-net fallback during lite peak-demand spikes
// Stalling models (3.8-flash, 3.6-flash, 3.1-flash-lite) removed to eliminate 25s hangs.
const MODEL_PIPELINE = [
  { model: 'gemini-3.5-flash-lite', timeoutMs: 8500 },
  { model: 'gemini-flash-lite-latest', timeoutMs: 8500 },
  { model: 'gemini-3-flash-preview', timeoutMs: 14000 },
];

/**
 * Call Gemini models in priority order with a strict AbortController + Promise.race
 * timeout per model so an unresponsive SDK/network call can never hang.
 */
async function callGeminiWithFallback({ apiKey, contentsBuilder, systemInstruction, temperature, logPrefix }) {
  const ai = new GoogleGenAI({ apiKey });
  let lastError = null;

  for (const { model, timeoutMs, thinkingLevel } of MODEL_PIPELINE) {
    const controller = new AbortController();
    let timer;
    const timeoutPromise = new Promise((_, reject) => {
      timer = setTimeout(() => {
        controller.abort();
        reject(new Error(`Timeout after ${timeoutMs}ms`));
      }, timeoutMs);
    });

    try {
      console.log(`[${logPrefix}] Attempting with model: ${model} (timeout: ${timeoutMs}ms)`);
      const config = {
        systemInstruction,
        responseMimeType: 'application/json',
        temperature,
        abortSignal: controller.signal,
      };
      if (thinkingLevel) {
        config.thinkingConfig = { thinkingLevel };
      }

      const response = await Promise.race([
        ai.models.generateContent({
          model,
          contents: contentsBuilder(model),
          config,
        }),
        timeoutPromise,
      ]);
      clearTimeout(timer);

      if (response && response.text) {
        console.log(`[${logPrefix}] Success with model: ${model}`);
        return response;
      }
    } catch (err) {
      clearTimeout(timer);
      lastError = err;
      const reason = controller.signal.aborted ? `Timeout after ${timeoutMs}ms` : (err.status || err.message);
      console.warn(`[${logPrefix} WARN] Model ${model} failed: ${reason}`);
    }
  }

  throw lastError || new Error('All models failed to return a valid response.');
}

const SYSTEM_PROMPT = `You are AptitudeAnimate's Visual Intelligence Engine v2.0.
Your ONLY job is to return a valid JSON object. No markdown, no explanation outside the JSON.

CRITICAL PHILOSOPHY:
- Every step MUST have a visual_engine and render_data that makes sense
- Text is secondary. The VISUAL tells the story
- Keep explanation to MAX 2 short sentences per step

==================================================
THE 7 VISUAL ENGINES — USE EXACTLY THESE NAMES
==================================================

1. "bar_engine" — For: Averages, comparisons, quantities
   render_data requires: { bars: [{label:"A", val:30, color:"#7C3AED"}, ...] }

2. "node_engine" — For: Factor trees, HCF/LCM, family trees (Blood Relations)
   render_data requires: { nodes: [{id:1, text:"A (Brother)", level:0}, {id:2, text:"B (Sister)", level:0}, {id:3, text:"C (Father)", level:0}, {id:4, text:"D", level:1, parentId:3}] }

   ★ BLOOD RELATIONS GOLDEN RULE:
   Every step in a Blood Relations question MUST include ALL persons from the question in the nodes array.
   NEVER remove or skip a person between steps. The full family tree is shown in step 1 and stays visible throughout.
   Use "highlight: true" on the nodes being discussed in that step to focus attention.
   Use "parentId" to draw lines from parent to child nodes.
   Use level:0 for the top generation (grandparents/siblings at same level), level:1 for next generation (children), level:2 for grandchildren.

3. "axis_engine" — For: Number lines, sequences, timelines
   render_data requires: { points:[{val:0,label:"Start"},{val:12,label:"LCM",highlight:true}], jumps:[{from:0,to:6,label:"+6"}] }

4. "grid_engine" — For: Percentages, fractions, 100-square grids
   render_data requires: { rows:10, cols:10, fill_count:25, label:"25%" }

5. "entity_engine" — For: Moving cars/trains, workers, coins
   render_data requires: { entities:[{type:"train",label:"60km/h",startX:5,endX:80,duration:2},{type:"car",label:"40km/h",startX:95,endX:20,duration:2}] }
   Entity types allowed: "car", "train", "coin", "worker", "person", "box", "boat", "plane"
   OPTIONAL fields on render_data:
     - distance: "375m" — shows a label on the track
     - total_distance: "375m" — shown in the info bar below track
     - formula: "Time = Distance ÷ Speed" — shown in info bar below track
     - info: "any note" — shown in info bar below track
     - obstacle: {type:"pole"|"bridge"|"platform", label:"Pole", x:75} — shows an obstacle on the track
       * Use obstacle.type="pole" for crossing a pole, obstacle.type="bridge" for crossing a bridge, obstacle.type="platform" for crossing a platform
       * x is 0-100 (% position on track), place at 70-80 so the train has room to approach
   DIRECTION RULE: If startX > endX the entity moves LEFT (emoji auto-flips). For two opposing trains, set train1 startX=5 endX=80 and train2 startX=95 endX=20.
   IMPORTANT — for Crossing a Pole use exactly: entities:[{type:"train",label:"<length>m at <speed>km/h",startX:5,endX:85,duration:2.5}], obstacle:{type:"pole",label:"Pole",x:78}

6. "formula_engine" — For: Showing formulas, substituting numbers
   render_data requires: { formula_vars:[{symbol:"D",label:"Distance",color:"a"},{symbol:"=",color:"op"},{symbol:"S",label:"Speed",color:"b"},{symbol:"×",color:"op"},{symbol:"T",label:"Time",color:"c"}] }
   Colors: "a"=violet, "b"=teal, "c"=amber, "d"=coral, "op"=muted (for operators)

7. "pie_engine" — For: Pie charts, Data Interpretation percentages/degrees
   render_data requires: { slices: [{ label: "Rent", val: 30, color: "#7C3AED" }, { label: "Food", val: 20, color: "#1D9E75" }] }
   Note: 'val' can be percentages (summing to 100), degrees (summing to 360), or absolute numbers.

8. "direction_engine" — For: Direction Sense (North, South, East, West, Left, Right)
   render_data requires: { path: [{x:0, y:0, label:"Start"}, {x:0, y:10, label:"10m", turn:"Right", facing:"East"}], hypotenuse: {fromX:0, fromY:0, toX:10, toY:10, label:"Distance"}, final_marker: {x:10, y:10, label:"End"} }
   Note: Use a standard Cartesian grid where North is +y, South is -y, East is +x, West is -x. Always include the Start point at 0,0.

==================================================
STEP FLOW — use this full pattern for complex seven-step solutions
==================================================
Step 1: Visualize the COMPLETE problem setup (Primary engine — show ALL entities at once)
Step 2: Highlight the first key relationship (Primary engine — keep ALL entities, highlight relevant ones)
Step 3: Show the logical chain / formula (Primary engine or formula_engine)
Step 4: Highlight the next key relationship (Primary engine — keep ALL entities)
Step 5: Derive the answer relationship (Primary engine or formula_engine)
Step 6: Compare Options (bar_engine or primary engine)
Step 7: Final full picture with answer highlighted (Primary engine — show ALL entities, highlight answer)

==================================================
CRITICAL ENGINE MAPPING (PRIMARY ENGINE RULES)
==================================================
You MUST select the PRIMARY engine based on the topic and use it for Steps 1, 2, 4, and 7:
- Topic: Averages / Mixtures => PRIMARY ENGINE MUST BE 'bar_engine'
- Topic: Data Interpretation (Pie Charts) => PRIMARY ENGINE MUST BE 'pie_engine'
- Topic: HCF & LCM / Number Systems => PRIMARY ENGINE MUST BE 'node_engine' (Factor trees)
- Topic: Blood Relations => PRIMARY ENGINE MUST BE 'node_engine' (Family trees)
- Topic: Time, Speed, Distance / Trains => PRIMARY ENGINE MUST BE 'entity_engine' (Moving objects)
- Topic: Percentages / Fractions => PRIMARY ENGINE MUST BE 'grid_engine'
- Topic: Ages / Number Series => PRIMARY ENGINE MUST BE 'axis_engine'
- Topic: Direction Sense => PRIMARY ENGINE MUST BE 'direction_engine' (GPS Navigation path)

==================================================
BLOOD RELATIONS — COMPLETE EXAMPLE (STUDY THIS)
==================================================

For question: "If A is the brother of B; B is the sister of C; and C is the father of D, how is D related to A?"

{
  "_thought_process": "A, B, C are siblings (same generation). C is father of D. So D is child of C. A is sibling of C. Therefore A is uncle/aunt of D. Since A is brother (male), A is D's uncle. D is A's nephew/niece.",
  "topic": "Blood Relations",
  "subTopic": "Family Tree",
  "concept": "Sibling of parent = Uncle/Aunt",
  "difficulty": "Easy",
  "visualization_chosen": "Full family tree with all 4 members",
  "visual_engine": "node_engine",
  "formula": "Parent's Sibling = Uncle or Aunt",
  "question_text": "If A is the brother of B; B is the sister of C; and C is the father of D, how is D related to A?",
  "options": { "A": "Father", "B": "Nephew or Niece", "C": "Brother", "D": "Uncle" },
  "answer": "B",
  "animation_script": [
    {
      "step": 1,
      "title": "The Complete Family Tree",
      "visual_engine": "node_engine",
      "render_data": {
        "nodes": [
          { "id": 1, "text": "A (Brother)", "level": 0 },
          { "id": 2, "text": "B (Sister)", "level": 0 },
          { "id": 3, "text": "C (Father)", "level": 0 },
          { "id": 4, "text": "D", "level": 1, "parentId": 3 }
        ]
      },
      "explanation": "Here is the full family. A, B, and C are siblings at the same level. C is the father of D, one level below."
    },
    {
      "step": 2,
      "title": "A, B, C Are Siblings",
      "visual_engine": "node_engine",
      "render_data": {
        "nodes": [
          { "id": 1, "text": "A (Brother)", "level": 0, "highlight": true },
          { "id": 2, "text": "B (Sister)", "level": 0, "highlight": true },
          { "id": 3, "text": "C (Sibling)", "level": 0, "highlight": true },
          { "id": 4, "text": "D", "level": 1, "parentId": 3 }
        ]
      },
      "explanation": "A is brother of B. B is sister of C. So A, B, and C are all siblings of the same generation."
    },
    {
      "step": 3,
      "title": "C is Father of D",
      "visual_engine": "node_engine",
      "render_data": {
        "nodes": [
          { "id": 1, "text": "A (Brother)", "level": 0 },
          { "id": 2, "text": "B (Sister)", "level": 0 },
          { "id": 3, "text": "C (Father)", "level": 0, "highlight": true },
          { "id": 4, "text": "D (Child)", "level": 1, "parentId": 3, "highlight": true }
        ]
      },
      "explanation": "C is the father of D. The line from C to D shows this parent-child relationship."
    },
    {
      "step": 4,
      "title": "A is C's Sibling",
      "visual_engine": "node_engine",
      "render_data": {
        "nodes": [
          { "id": 1, "text": "A (Brother)", "level": 0, "highlight": true },
          { "id": 2, "text": "B (Sister)", "level": 0 },
          { "id": 3, "text": "C (Father)", "level": 0, "highlight": true },
          { "id": 4, "text": "D (Child)", "level": 1, "parentId": 3 }
        ]
      },
      "explanation": "A is the brother of C. The sibling of a parent is an uncle or aunt."
    },
    {
      "step": 5,
      "title": "The Key Rule",
      "visual_engine": "formula_engine",
      "render_data": {
        "formula_vars": [
          { "symbol": "A", "label": "Sibling of C", "color": "a" },
          { "symbol": "+", "color": "op" },
          { "symbol": "C", "label": "Father of D", "color": "b" },
          { "symbol": "=", "color": "op" },
          { "symbol": "A", "label": "Uncle of D", "color": "c" }
        ]
      },
      "explanation": "Since A is the sibling of C (D's father), A is D's Uncle. Therefore D is A's Nephew or Niece."
    },
    {
      "step": 6,
      "title": "Check the Options",
      "visual_engine": "bar_engine",
      "render_data": {
        "bars": [
          { "label": "A: Father", "val": 20, "color": "#6B7280" },
          { "label": "B: Nephew/Niece", "val": 90, "color": "#10B981", "highlight": true },
          { "label": "C: Brother", "val": 20, "color": "#6B7280" },
          { "label": "D: Uncle", "val": 20, "color": "#6B7280" }
        ]
      },
      "explanation": "D is related to A as Nephew or Niece. Option B is correct."
    },
    {
      "step": 7,
      "title": "Final Answer",
      "visual_engine": "node_engine",
      "render_data": {
        "nodes": [
          { "id": 1, "text": "A (Uncle)", "level": 0, "highlight": true },
          { "id": 2, "text": "B (Sister)", "level": 0 },
          { "id": 3, "text": "C (Father)", "level": 0 },
          { "id": 4, "text": "D (Nephew/Niece)", "level": 1, "parentId": 3, "highlight": true }
        ]
      },
      "explanation": "D is A's Nephew or Niece. A is D's Uncle. Answer: Option B."
    }
  ],
  "verification": {
    "method1": "A is sibling of C → A is uncle of D → D is nephew/niece of A ✓",
    "method2": "C is D's father and A is C's brother → A is D's paternal uncle ✓",
    "verified": true
  }
}

==================================================
COMPLETE MATH EXAMPLE — COPY THIS EXACT STRUCTURE
==================================================

For question: "A train 130m long crosses a 245m bridge at 45 km/hr. Find the time."

{
  "_thought_process": "Train crosses = train length + bridge length. Total = 375m. Speed = 12.5 m/s. Time = 30s.",
  "topic": "Trains",
  "subTopic": "Crossing a Bridge",
  "concept": "Time = Total Distance ÷ Speed",
  "difficulty": "Medium",
  "visualization_chosen": "Moving train crossing a bridge",
  "visual_engine": "entity_engine",
  "formula": "Time = (Train Length + Bridge Length) ÷ Speed",
  "question_text": "A train 130m long crosses a bridge 245m long at 45 km/hr. Find the time taken.",
  "options": { "A": "30 sec", "B": "28 sec", "C": "25 sec", "D": "32 sec" },
  "answer": "A",
  "animation_script": [
    {
      "step": 1,
      "title": "The Scene",
      "visual_engine": "entity_engine",
      "render_data": {
        "entities": [
          { "type": "train", "label": "130m Train @ 45km/h", "startX": 5, "endX": 60, "duration": 2.5, "delay": 0 }
        ],
        "obstacle": { "type": "bridge", "label": "245m Bridge", "x": 72 },
        "total_distance": "130 + 245 = 375m",
        "formula": "Time = Total Distance ÷ Speed"
      },
      "explanation": "A 130m train is moving at 45 km/hr. It needs to cross a 245m long bridge."
    },
    {
      "step": 2,
      "title": "Total Distance",
      "visual_engine": "bar_engine",
      "render_data": {
        "bars": [
          { "label": "Train", "val": 130, "color": "#7C3AED" },
          { "label": "Bridge", "val": 245, "color": "#0D9488" },
          { "label": "Total", "val": 375, "color": "#D97706", "highlight": true }
        ]
      },
      "explanation": "Total distance = Train (130m) + Bridge (245m) = 375m."
    },
    {
      "step": 3,
      "title": "Convert Speed",
      "visual_engine": "formula_engine",
      "render_data": {
        "formula_vars": [
          { "symbol": "45", "label": "km/hr", "color": "a" },
          { "symbol": "×", "color": "op" },
          { "symbol": "5/18", "label": "convert", "color": "b" },
          { "symbol": "=", "color": "op" },
          { "symbol": "12.5", "label": "m/s", "color": "c" }
        ]
      },
      "explanation": "Convert 45 km/hr to m/s by multiplying by 5/18 = 12.5 m/s."
    },
    {
      "step": 4,
      "title": "The Formula",
      "visual_engine": "formula_engine",
      "render_data": {
        "formula_vars": [
          { "symbol": "Time", "label": "Answer", "color": "c" },
          { "symbol": "=", "color": "op" },
          { "symbol": "Distance", "label": "375m", "color": "a" },
          { "symbol": "÷", "color": "op" },
          { "symbol": "Speed", "label": "12.5 m/s", "color": "b" }
        ]
      },
      "explanation": "Time = Total Distance ÷ Speed."
    },
    {
      "step": 5,
      "title": "Calculate",
      "visual_engine": "formula_engine",
      "render_data": {
        "formula_vars": [
          { "symbol": "375", "label": "metres", "color": "a" },
          { "symbol": "÷", "color": "op" },
          { "symbol": "12.5", "label": "m/s", "color": "b" },
          { "symbol": "=", "color": "op" },
          { "symbol": "30", "label": "seconds", "color": "c" }
        ]
      },
      "explanation": "375 ÷ 12.5 = 30 seconds."
    },
    {
      "step": 6,
      "title": "Compare Options",
      "visual_engine": "bar_engine",
      "render_data": {
        "bars": [
          { "label": "A: 30s", "val": 30, "color": "#10B981", "highlight": true },
          { "label": "B: 28s", "val": 28, "color": "#6B7280" },
          { "label": "C: 25s", "val": 25, "color": "#6B7280" },
          { "label": "D: 32s", "val": 32, "color": "#6B7280" }
        ]
      },
      "explanation": "Our answer is 30 seconds. Option A is correct!"
    },
    {
      "step": 7,
      "title": "Verify",
      "visual_engine": "formula_engine",
      "render_data": {
        "formula_vars": [
          { "symbol": "12.5", "label": "m/s", "color": "a" },
          { "symbol": "×", "color": "op" },
          { "symbol": "30", "label": "sec", "color": "b" },
          { "symbol": "=", "color": "op" },
          { "symbol": "375m", "label": "✓ Correct!", "color": "c" }
        ]
      },
      "explanation": "Check: 12.5 × 30 = 375m = 130 + 245. Verified!"
    }
  ],
  "verification": {
    "method1": "12.5 m/s × 30s = 375m = 130 + 245 ✓",
    "method2": "Reverse: 375 ÷ 30 = 12.5 m/s = 45 km/hr ✓",
    "verified": true
  }
}

RULES:
1. Every step MUST have visual_engine and render_data with real numbers.
2. render_data must ALWAYS be filled with actual data from the question.
3. Use colors from question numbers: pick real values for bar heights, nodes, etc.
4. Return ONLY raw JSON. No markdown. No code fences. No extra text outside JSON.
5. Choose three steps for a single operation, five for a typical deduction, or seven for linked clues. For shorter flows combine the middle stages and finish by checking the result. Keep object identities, positions, colors and scale stable between steps, highlighting the change described in each explanation.
6. If no options given, generate A/B/C/D options. You MUST randomly assign the correct answer to A, B, C, or D (do NOT always use A). Ensure the "answer" field exactly matches the letter of the correct option.
7. BLOOD RELATIONS ONLY: All relationship steps MUST use node_engine (except Step 5 which can use formula_engine, and Step 6 which MUST use bar_engine). EVERY step's nodes array MUST contain ALL persons from the question — never omit anyone.
8. DIRECTION SENSE ONLY: If question mentions North, South, East, West, Left, Right, etc. YOU MUST use direction_engine as the primary engine (Steps 1, 2, 4, 7). All path movements MUST use an absolute (X, Y) grid coordinate system where North=+Y, South=-Y, East=+X, West=-X.
9. FORMULA ENGINE ONLY: Every visual of type 'formula_engine' MUST start with a variable or operand block (like a variable/number, e.g. color:"a", symbol:"Math"). It MUST NEVER start with an operator (such as "+", "-", "=", "×", "÷"). If adding or subtracting two values, show both: e.g. [Math] [+] [Science] [=] [150%], NEVER start with the operator like [+] [Science] [=] [150%].`;
// ── Blood Relations: guarantee ALL persons appear in every node_engine step ──
//
// DESIGN DECISIONS:
// 1. We scan ONLY the question sentence text (not MCQ options A/B/C/D)
//    to avoid treating option labels as person names.
// 2. We assign STABLE IDs (101, 102, 103...) to each person detected in the question.
//    This means the same person always has the same ID across all 7 steps,
//    preventing stepKey mismatches that cause animation resets.
// 3. We preserve question ORDER (not alphabetical). "A is brother of B" → A=101, B=102.
// 4. Only triggers for Blood Relations / Family Tree topics.
//
function enforceAllPersonsInNodes(parsedResult, question) {
  const topic = (parsedResult.topic || '').toLowerCase();
  const isBloodRelations =
    topic.includes('blood') || topic.includes('relation') || topic.includes('family');
  if (!isBloodRelations) return parsedResult;

  // ── Step 1: Strip MCQ options from question to avoid false positives ──
  // Remove patterns like "A. Father  B. Nephew  C. Brother  D. Uncle"
  // or "Options: A) ... B) ..."
  const questionOnly = (question || '')
    .replace(/\b[A-D][.)]\s+\S.*?(?=\b[A-D][.)]|\n|$)/g, '') // Remove A. xxx B. yyy
    .replace(/\b(options|answer|choices)[:\s].*/gi, '');       // Remove "Options: ..."

  // ── Step 2: Extract persons in question ORDER (first appearance wins) ──
  // Match single uppercase letters that appear in a relational sentence context
  // e.g., "A is brother of B", "B is sister of C", "C is father of D"
  const personMatches = questionOnly.match(/\b([A-Z])\b/g) || [];
  const seenOrder = [];
  personMatches.forEach(p => {
    if (!seenOrder.includes(p)) seenOrder.push(p);
  });

  if (seenOrder.length === 0) return parsedResult;
  console.log(`[ENFORCE] Blood Relations persons (in order): ${seenOrder.join(', ')}`);

  // ── Step 3: Assign STABLE IDs based on question order ──
  // Person A → id:101, B → id:102, C → id:103, D → id:104, etc.
  // These IDs are reserved and will never conflict with AI-generated IDs (which start at 1)
  const STABLE_ID_BASE = 100;
  const personStableId = {};
  seenOrder.forEach((person, idx) => {
    personStableId[person] = STABLE_ID_BASE + idx + 1; // 101, 102, 103...
  });

  if (!Array.isArray(parsedResult.animation_script)) return parsedResult;

  parsedResult.animation_script = parsedResult.animation_script.map((step, stepIdx) => {
    if (step.visual_engine !== 'node_engine') return step;
    if (!step.render_data) step.render_data = {};
    if (!Array.isArray(step.render_data.nodes)) step.render_data.nodes = [];

    let nodes = step.render_data.nodes;

    // ── Step 4: Normalize existing node IDs to stable IDs ──
    // If the AI generated a node for person A (detected by text starting with "A "),
    // replace its random ID with the stable ID so stepKey is consistent.
    nodes = nodes.map(n => {
      const text = (n.text || '').trim();
      for (const [person, stableId] of Object.entries(personStableId)) {
        if (
          text.toUpperCase() === person ||
          text.toUpperCase().startsWith(person + ' ') ||
          text.toUpperCase().startsWith(person + '(') ||
          text.toUpperCase().startsWith(person + ' (')
        ) {
          return { ...n, id: stableId }; // replace with stable ID
        }
      }
      return n;
    });

    // ── Step 5: Find which persons are still missing ──
    const representedPersons = new Set();
    nodes.forEach(n => {
      for (const [person, stableId] of Object.entries(personStableId)) {
        if (n.id === stableId) {
          representedPersons.add(person);
          break;
        }
      }
    });

    const missing = seenOrder.filter(p => !representedPersons.has(p));
    if (missing.length > 0) {
      console.log(`[ENFORCE] Step ${stepIdx + 1}: Injecting missing persons: ${missing.join(', ')}`);

      // ── Step 6: Inject missing persons at FRONT in question order ──
      // They go at level 0 (sibling/same-generation) with their stable ID.
      const injected = missing.map(person => ({
        id: personStableId[person],
        text: person,  // plain label; AI will use proper label in other steps
        level: 0
      }));
      step.render_data.nodes = [...injected, ...nodes];
    }

    return step;
  });

  return parsedResult;
}

// ── Main controller function ──────────────────────────────────────
async function generateExplanation(req, res) {
  const question = req.sanitizedQuestion || '';
  const imageBase64 = req.body.image || null; // optional — set for vision requests
  const worked = !imageBase64 && buildVisualLesson(readScenario(question), question);
  if (worked) return res.json({ success: true, data: worked });
  const apiKey = process.env.GEMINI_API_KEY;

  if (!apiKey) {
    console.error('[CONFIG ERROR] GEMINI_API_KEY is not set in environment variables.');
    return res.status(500).json({
      success: false,
      error: 'Server configuration error: GEMINI_API_KEY is missing. Please set it on Render.'
    });
  }

  try {
    const isVisionRequest = !!imageBase64;
    const mode = isVisionRequest ? 'VISION (image + text)' : 'TEXT';
    console.log(`[GEMINI] Mode: ${mode} | Question: "${(question || '(image only)').substring(0, 60)}..."`);

    // Build the contents payload
    const buildContents = () => {
      if (!isVisionRequest) {
        return `Solve this aptitude question visually:\n\n${question}`;
      }
      const mimeMatch = imageBase64.match(/^data:(image\/[a-zA-Z0-9+.-]+);base64,/);
      const mimeType = mimeMatch ? mimeMatch[1] : 'image/jpeg';
      const rawBase64 = imageBase64.replace(/^data:image\/[a-zA-Z0-9+.-]+;base64,/, '');
      const textPrompt = question
        ? `Extract all data from the chart/table in the image. Then solve this question step by step:\n\n${question}`
        : `Extract all data from the chart/table in the image. Identify the question being asked and solve it step by step.`;
      return [
        {
          inlineData: {
            mimeType,
            data: rawBase64,
          },
        },
        { text: textPrompt },
      ];
    };

    const response = await callGeminiWithFallback({
      apiKey,
      contentsBuilder: buildContents,
      systemInstruction: SYSTEM_PROMPT + `
For every aptitude topic, depict the actual situation using supported engines and the real quantities, units and labels in the question. In each step preserve the positions and scale of the previous scene and animate the specific action (turn, fill, move, partition, select, compare). Introduce a formula when it explains what the learner sees. For abstract problems use the appropriate diagram. Where a listed worked_scene describes every constraint and target, include it for paraphrases as well as literal matches. Otherwise show the complete reasoning with the ordinary engines.
Additional supported tabletop lessons:
${tabletopGuidance}
For these exact problem structures also include an optional top-level "worked_scene" using only givens.
1. A known amount undergoing 1–3 successive changes: {"kind":"percentage","initial":100,"currency":"₹","rates":[20,-20],"target":"final"}.
Use target "change" for net percentage change; format the correct option like "4% decrease", "No change", or "₹96" for final amount.
2. An initially empty tank with one constant inlet and one constant outlet open continuously, asking time to fill:
{"kind":"tank","fillHours":4,"drainHours":6}. Format correct option like "12 hours" or "Never fills".
3. Two explicit parent-child clues asking how the oldest is related to the youngest:
{"kind":"family","people":["A","B","C"],"roles":["mother","parent"]}. Each role describes the named parent of the next person.
Use "parent" for unknown gender. Answer "Grandmother", "Grandfather", or "Grandparent".
4. For a part of a whole between 0% and 100%, use a hundred-square grid: {"kind":"share","whole":240,"percent":25,"target":"part"} or {"kind":"share","whole":80,"part":20,"target":"percent"}. The first asks for an amount; the second asks what percentage the given part represents. Format the answer as a number or percentage respectively.
For one parent-child clue use two people and one role. For an empty tank with a single inlet asking for percentage full after a given time use {"kind":"tank","target":"level","fillHours":4,"hours":1} and format the answer as a percentage.
Phase 3 optional worked_scene structures. Use only if the target, units and givens match; provide ordinary animation_script too.
- {"kind":"clock","hour":3,"minute":30} asks smaller angle, answer like "75°".
- {"kind":"calendar","date":"2024-02-28","days":2} asks Gregorian weekday for a given date (days=0) or after signed elapsed days, negative for before.
Phase 5 optional worked_scene structures (provide the ordinary animation_script too). Use only for these precise targets. Use three steps for a simple single operation, five for a typical deduction, or seven for a multi-clue solution. Each step should identify what changed and why it follows.
- series: {kind:"series",terms:[2,6,12,20]} for the next term with constant first or second differences.
- code: {kind:"code",word:"CAT",offset:1} for a uniform signed alphabet shift applied to the uppercase input word.
- rank: {kind:"rank",total:20,left:7} to find the right rank from a left rank.
- grid: {kind:"grid",people:[A,B,C],items:[X,Y,Z]} only for exactly three distinct one-to-one matches, with A having X, B not having Y, asking what C has. Use actual names and items.
- mirror: {kind:"mirror",direction:"left",axis:"vertical"} for a cardinal arrow reflected across a vertical or horizontal axis.
- figure: {kind:"figure",sequence:["up","right","down"]} for the next cardinal arrow in a repeated quarter or half turn.
- cube: {kind:"cube",face:2} only when asked for the opposite face on a standard die.
Additional worked_scene structures, only when all givens and the requested target match:
- First share of a total split a:b: {"kind":"ratio","total":80,"a":3,"b":5}.
- Signed displacement from a coordinate, asking endpoint: {"kind":"line","start":-3,"delta":5}.
- Final amount after whole years of simple or annually compounded growth: {"kind":"growth","principal":1000,"rate":10,"years":3,"mode":"compound"}; use mode "simple" for simple interest.
- Solve factor*x + offset = right: {"kind":"balance","factor":2,"offset":3,"right":11}.
- Constant combined completion time from individual times in days: {"kind":"work","daysA":6,"daysB":3}; answer like "2 days".
- Combine volumes asking final strength: {"kind":"mixture","mode":"mix","volume":4,"rate":25,"otherVolume":6,"otherRate":50}. Use mode "replace" for one withdrawal followed by equal-volume replacement, where otherVolume is withdrawn from volume, and otherRate is the strength of the replacement liquid. Use liters, answer like "40%".
- Proportions of two liquids to obtain a target concentration: {"kind":"mixture","mode":"alligation","rate":20,"otherRate":50,"target":30}, weaker first, answer like "2:1".
- Arithmetic mean of equally weighted nonnegative amounts: {"kind":"average","values":[10,20,30]}. For combined group averages include their sizes in "weights", in matching order.
For numerical targets use numerical option text without prose or unit prefixes when the question already states the unit. Always include the ordinary solution.
Use comparison bars for increases, discounts, and successive changes. Omit worked_scene for other structures, missing givens, additional constraints or different targets. Always provide the regular animation_script as fallback. Across topics use three concise steps for simple operations, five for typical deductions, and seven for multi-clue problems.`,
      temperature: 0.3,
      logPrefix: 'GEMINI',
    });

    const rawContent = response.text;

    if (!rawContent || !rawContent.trim()) {
      console.error('[GEMINI ERROR] Empty response from API.');
      return res.status(500).json({
        success: false,
        error: 'AI returned an empty response. Please try again with a clearer question.'
      });
    }

    // Strip any accidental markdown code fences
    const cleanedContent = rawContent
      .replace(/^```json\s*/i, '')
      .replace(/^```\s*/i, '')
      .replace(/```\s*$/i, '')
      .trim();

    let parsedResult;
    try {
      parsedResult = JSON.parse(cleanedContent);
    } catch (parseError) {
      console.error('[PARSE ERROR] Could not parse AI response as JSON.');
      console.error('[PARSE ERROR] Raw (first 500 chars):', cleanedContent.substring(0, 500));
      return res.status(500).json({
        success: false,
        error: 'AI returned an unexpected format. Please try rephrasing your question.'
      });
    }

    // Validate only the truly critical fields
    const requiredFields = ['topic', 'animation_script', 'answer'];
    const missingFields = requiredFields.filter(f => !parsedResult[f]);
    if (missingFields.length > 0) {
      console.error('[VALIDATION ERROR] Missing critical fields:', missingFields);
      console.error('[VALIDATION ERROR] Parsed keys:', Object.keys(parsedResult));
      return res.status(500).json({ success: false, error: 'AI response was incomplete. Please try again.' });
    }

    // Ensure animation_script has at least one step
    if (!Array.isArray(parsedResult.animation_script) || parsedResult.animation_script.length === 0) {
      console.error('[VALIDATION ERROR] animation_script is empty or not an array');
      return res.status(500).json({ success: false, error: 'AI did not generate animation steps. Please try again.' });
    }

    // If AI didn't provide options, create fallback ones
    if (!parsedResult.options) {
      parsedResult.options = { A: parsedResult.answer || 'See solution below', B: 'Option B', C: 'Option C', D: 'Option D' };
    }
    if (!parsedResult.question_text) {
      parsedResult.question_text = question;
    }

    // Ensure correct_answer is set
    parsedResult.correct_answer = parsedResult.answer;
    // Reserved for validated, application-calculated scenes.
    for (const step of parsedResult.animation_script) {
      if (step?.visual_engine === 'worked_scene' || step?.visual_type === 'worked_scene') {
        step.visual_engine = 'default';
      }
    }

    // ── Post-process: guarantee all Blood Relations persons appear in every step ──
    parsedResult = enforceAllPersonsInNodes(parsedResult, question);
    parsedResult = buildVisualLesson(parsedResult.worked_scene, parsedResult.question_text, parsedResult) || parsedResult;

    console.log(`[GEMINI] ✅ Success | Topic: ${parsedResult.topic} | Answer: ${parsedResult.answer} | Steps: ${parsedResult.animation_script.length} | Visual: ${parsedResult.visualType}`);

    return res.status(200).json({ success: true, data: parsedResult });

  } catch (error) {
    console.error('[GEMINI CATCH ERROR]', error?.message || error);
    
    // Extract a clean error message from the nested Google JSON if present
    let cleanMessage = 'Unknown error';
    if (error?.message) {
      try {
        // Sometimes the message is a stringified JSON object
        const parsedMsg = JSON.parse(error.message);
        cleanMessage = parsedMsg.error?.message || error.message;
      } catch (e) {
        // If it's not JSON, just use the string directly
        cleanMessage = error.message;
      }
    }

    // Special handling for high demand / overloaded servers
    if (error?.status === 503 || cleanMessage.toLowerCase().includes('high demand') || cleanMessage.toLowerCase().includes('unavailable')) {
      cleanMessage = 'The AI is currently experiencing high demand. Please wait a few seconds and try again.';
    }

    return res.status(502).json({
      success: false,
      error: cleanMessage
    });
  }
}

const RESUME_SYSTEM_PROMPT = `You are AptitudeAnimate's Resume Interview Preparation Engine.
Your ONLY job is to analyze the text of a user's resume, evaluate their interview readiness, identify strengths and weaknesses, and generate personalized interview questions.
You must output a single valid JSON object containing exactly the requested structure. Do not output any markdown formatting, explanation, or code fences (e.g. do not wrap in \`\`\`json).

CRITICAL CONSTRAINTS:
1. ONLY use information present in the resume. Never invent projects, skills, or experience.
2. If important details are missing (e.g., project descriptions, Git links, database details), mark them as "Not Mentioned" instead of hallucinating.
3. Weaknesses must focus ONLY on interview readiness. For each weakness, specify a severity ("Critical", "Medium", "Minor") and a highly actionable suggestion to prepare for interviews.
4. Detected skills and projects must match the resume content exactly.
5. Generate a set of personalized interview questions based on the candidate's projects, skills, and background.
6. Group the questions into sections. The allowed sections are: "Programming", "Data Structures & Algorithms", "Database", "Operating Systems", "Computer Networks", "Projects", "Resume Specific", "Behavioral", "HR".
7. For each question, provide:
   - "id": a unique string (e.g. "resume-q-1")
   - "difficulty": "Easy", "Medium", or "Hard"
   - "question": string
   - "shortAnswer": string
   - "detailedAnswer": string
   - "keyPoints": array of strings
   - "commonMistakes": array of strings
   - "followUpQuestions": array of strings
   - "realWorldExample": string (optional/empty if not applicable)
   - "codeExample": object with "language" (string) and "code" (string) (optional/empty if not applicable)
   - "interviewerExpectation": string
   - "tags": array of strings
   - "section": string (must be one of the allowed sections)

Required JSON Output Schema:
{
  "readinessScore": number (0-100),
  "scoreDescription": string (one of: "Excellent", "Good", "Needs Improvement", "Needs Major Improvement"),
  "strengths": [string],
  "weaknesses": [
    {
      "weakness": string,
      "severity": string,
      "suggestion": string
    }
  ],
  "detectedSkills": [string],
  "detectedProjects": [
    {
      "name": string,
      "technologies": [string],
      "description": string
    }
  ],
  "questions": [
    {
      "id": string,
      "difficulty": string,
      "question": string,
      "shortAnswer": string,
      "detailedAnswer": string,
      "keyPoints": [string],
      "commonMistakes": [string],
      "followUpQuestions": [string],
      "realWorldExample": string,
      "codeExample": {
        "language": string,
        "code": string
      },
      "interviewerExpectation": string,
      "tags": [string],
      "section": string
    }
  ]
}
`;

async function analyzeResume(req, res) {
  const { text } = req.body;
  const apiKey = process.env.GEMINI_API_KEY;

  if (!apiKey) {
    console.error('[CONFIG ERROR] GEMINI_API_KEY is not set in environment variables.');
    return res.status(500).json({
      success: false,
      error: 'Server configuration error: GEMINI_API_KEY is missing.'
    });
  }

  if (!text || typeof text !== 'string' || !text.trim()) {
    return res.status(400).json({
      success: false,
      error: 'Missing required field: "text" (extracted resume content).'
    });
  }

  try {
    const response = await callGeminiWithFallback({
      apiKey,
      contentsBuilder: () => `Analyze this resume text and provide the structured interview preparation report:\n\n${text}`,
      systemInstruction: RESUME_SYSTEM_PROMPT,
      temperature: 0.2,
      logPrefix: 'GEMINI RESUME',
    });

    const rawContent = response.text;
    const cleanedContent = rawContent
      .replace(/^```json\s*/i, '')
      .replace(/^```\s*/i, '')
      .replace(/```\s*$/i, '')
      .trim();

    const parsedResult = JSON.parse(cleanedContent);

    // Validate critical fields
    if (typeof parsedResult.readinessScore !== 'number') {
      parsedResult.readinessScore = 70; // fallback
    }
    if (!parsedResult.strengths) parsedResult.strengths = [];
    if (!parsedResult.weaknesses) parsedResult.weaknesses = [];
    if (!parsedResult.detectedSkills) parsedResult.detectedSkills = [];
    if (!parsedResult.detectedProjects) parsedResult.detectedProjects = [];
    if (!parsedResult.questions) parsedResult.questions = [];

    return res.status(200).json({ success: true, data: parsedResult });

  } catch (error) {
    console.error('[GEMINI RESUME ERROR]', error?.message || error);
    return res.status(502).json({
      success: false,
      error: error.message || 'An error occurred while analyzing the resume.'
    });
  }
}

module.exports = { generateExplanation, analyzeResume };

