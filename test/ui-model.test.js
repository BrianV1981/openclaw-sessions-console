import test from 'node:test';
import assert from 'node:assert/strict';
import { classifySession, deriveParticipants, deriveSpeakerType, extractThinkingSections, stripToolMarkers, isPureThinkingPayload } from '../public/ui-model.js';

test('speaker type mapping includes tool message id override', () => {
  assert.equal(deriveSpeakerType({ role: 'user', message_id: 'a' }, new Set()), 'human');
  assert.equal(deriveSpeakerType({ role: 'assistant', message_id: 'b' }, new Set(['b'])), 'tool');
  assert.equal(deriveSpeakerType({ role: 'system', message_id: 'c' }, new Set()), 'system');
  assert.equal(deriveSpeakerType({ role: 'toolResult', type: 'toolResult', message_id: 'tr1' }, new Set()), 'toolresult');
  assert.equal(deriveSpeakerType({ role: 'weird', message_id: 'd' }, new Set()), 'unknown');
});

test('session classification heuristics', () => {
  const humanLed = [
    { role: 'user', content_text: 'please do X' },
    { role: 'assistant', content_text: 'ok' },
  ];
  const agentInternal = [
    { role: 'assistant', content_text: 'plan' },
    { role: 'assistant', content_text: 'run tool' },
  ];
  const mixed = [
    { role: 'assistant', content_text: 'starting' },
    { role: 'assistant', content_text: 'doing many actions' },
    { role: 'assistant', content_text: 'still working' },
    { role: 'user', content_text: 'thanks' },
  ];

  assert.equal(classifySession(humanLed), 'Human-led');
  assert.equal(classifySession(agentInternal), 'Agent-internal');
  assert.equal(classifySession(mixed), 'Mixed');
});

test('participants include human and agent identity', () => {
  const participants = deriveParticipants([
    { role: 'user', content_text: 'hi' },
    { role: 'assistant', content_text: 'hello' },
  ], { agent_name: 'main' });

  assert.deepEqual(participants.sort(), ['agent:main', 'human']);
});

test('extractThinkingSections strips tagged and prefixed reasoning text', () => {
  const text = 'Answer line\n<thinking>private chain</thinking>\nReasoning: hidden block';
  const out = extractThinkingSections(null, text);
  assert.equal(out.visibleText, 'Answer line');
  assert.equal(out.thinkingChunks.length, 2);
});

test('extractThinkingSections picks up structured thinking object json', () => {
  const out = extractThinkingSections('{"type":"thinking","text":"secret"}', 'visible');
  assert.equal(out.thinkingChunks.length, 1);
});

test('stripToolMarkers removes synthetic tool marker lines', () => {
  const text = 'Visible\n[toolCall:functions.exec]\n[toolResult:functions.exec]\nStill visible';
  assert.equal(stripToolMarkers(text), 'Visible\nStill visible');
});

test('detects pure thinking payload text', () => {
  assert.equal(isPureThinkingPayload('{"type":"thinking","thinkingSignature":"abc"}'), true);
  assert.equal(isPureThinkingPayload('{"role":"assistant","content":"normal"}'), false);
  assert.equal(isPureThinkingPayload('plain assistant response'), false);
});
