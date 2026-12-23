import assert from 'node:assert/strict';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { Client } from '@modelcontextprotocol/client';
import { StdioClientTransport } from '@modelcontextprotocol/client/stdio';

const name = 'validate_demo_roster';

async function withClient(check: (client: Client) => Promise<void>) {
    const client = new Client({ name: 'roster-mcp-test', version: '0.1.0' });
    const transport = new StdioClientTransport({
        command: process.execPath,
        args: [fileURLToPath(new URL('server.mts', import.meta.url))],
        stderr: 'pipe'
    });
    try {
        await client.connect(transport);
        await check(client);
    } finally {
        await client.close();
    }
}

test('exposes exactly one read-only tool', { timeout: 10000 }, () => withClient(async client => {
    const { tools } = await client.listTools();
    assert.deepEqual(tools.map(tool => tool.name), [name]);
    assert.equal(tools[0].annotations?.readOnlyHint, true);
    assert.equal(tools[0].inputSchema.additionalProperties, false);
}));

test('valid fictional roster covers both shifts', { timeout: 10000 }, () => withClient(async client => {
    const result = await client.callTool({ name, arguments: { demoCase: 'valid' } });
    assert.equal(result.isError ?? false, false);
    assert.deepEqual(result.structuredContent, {
        demoCase: 'valid', valid: true, uncovered: 0,
        explanation: ['All shifts are covered and the engine found no hard-rule violations.']
    });
}));

test('fictional back-to-back shifts fail the engine rest rule', { timeout: 10000 }, () => withClient(async client => {
    const result = await client.callTool({ name, arguments: { demoCase: 'insufficient_rest' } });
    assert.equal(result.isError ?? false, false);
    const data = result.structuredContent;
    assert.ok(typeof data === 'object' && data !== null && 'valid' in data && 'uncovered' in data);
    assert.equal(data.valid, false);
    assert.equal(data.uncovered, 0);
    assert.match(JSON.stringify(result.content), /0h < 8h/);
}));

test('rejects unknown cases and extra data', { timeout: 10000 }, () => withClient(async client => {
    for (const args of [{ demoCase: 'not_a_demo' }, { demoCase: 'valid', roster: ['FICTIONAL_TEST_VALUE'] }]) {
        const result = await client.callTool({ name, arguments: args });
        assert.equal(result.isError, true);
        assert.doesNotMatch(JSON.stringify(result.content), /FICTIONAL_TEST_VALUE/);
    }
}));
