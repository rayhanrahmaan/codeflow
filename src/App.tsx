import { COMPILER_PHASES } from "./compiler";

/**
 * Placeholder page for STEP 0. The real dashboard (editor, pipeline bar and
 * phase panels) is built in STEPS 8 and 9.
 */
export default function App() {
  return (
    <main className="min-h-screen bg-slate-950 text-slate-100 flex items-center justify-center p-8">
      <div className="max-w-xl text-center space-y-4">
        <h1 className="text-3xl font-bold">Mini Compiler &amp; Phase Visualizer</h1>
        <p className="text-slate-400">
          Compiler Construction Lab, Metropolitan University. Scaffold is ready.
        </p>
        <ol className="flex flex-wrap justify-center gap-2 text-sm">
          {COMPILER_PHASES.map((phase, index) => (
            <li key={phase} className="rounded-full bg-slate-800 px-3 py-1 text-slate-300">
              {index + 1}. {phase}
            </li>
          ))}
        </ol>
      </div>
    </main>
  );
}
