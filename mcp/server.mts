import { McpServer } from '@modelcontextprotocol/server';
import { serveStdio } from '@modelcontextprotocol/server/stdio';
import * as z from 'zod/v4';
import { buildSlots, defaultConfig, validate } from '../src/engine.ts';
import type { Person, Task } from '../src/engine.ts';

const demoCase = z.enum(['valid', 'insufficient_rest']);
const config = { ...defaultConfig, days: 1 };
const people: Person[] = [
    { name: 'Demo A', leave: [] },
    { name: 'Demo B', leave: [] }
];
const tasks: Task[] = [
    { name: 'Sample task', req: 1, from: 8, to: 12, shiftLen: 2 }
];

function createServer(): McpServer {
    const server = new McpServer({ name: 'duty-roster-planner-demo', version: '0.1.0' });
    server.registerTool(
        'validate_demo_roster',
        {
            description: 'Check the hard rules and coverage of one bundled fictional duty roster. Does not accept user data.',
            inputSchema: z.strictObject({ demoCase }),
            outputSchema: z.object({
                demoCase,
                valid: z.boolean(),
                uncovered: z.number().int().nonnegative(),
                explanation: z.array(z.string())
            }),
            annotations: { readOnlyHint: true, idempotentHint: true, openWorldHint: false }
        },
        async ({ demoCase }) => {
            const slots = buildSlots(config, tasks);
            const assignment = demoCase === 'valid' ? [[0], [1]] : [[0], [0]];
            const violations = validate(config, people, tasks, slots, assignment);
            const uncovered = slots.reduce((total, slot, i) =>
                total + Math.max(0, tasks[slot.task].req - assignment[i].filter(person => person >= 0).length), 0);
            const valid = violations.length === 0 && uncovered === 0;
            const explanation = valid ? ['All shifts are covered and the engine found no hard-rule violations.'] : [
                ...violations,
                ...(uncovered ? [`${uncovered} required assignment(s) are uncovered.`] : [])
            ];
            return {
                structuredContent: { demoCase, valid, uncovered, explanation },
                content: [{ type: 'text', text: explanation.join('\n') }]
            };
        }
    );
    return server;
}

await serveStdio(createServer);
