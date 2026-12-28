import { test } from 'node:test';
import assert from 'node:assert/strict';
import { classifyContent, triageText, screenWithOptionalAi } from '../src/content-safety.mjs';

test('clean Arabic and English messages pass without flags', () => {
  for (const text of [
    'إيه أكتر كتاب عجبك السنة دي؟',
    'بحب المكسرات والقهوة الصبح جداً',
    'What habit made the biggest difference in your life?',
    'ربنا يوفقك في شغلك الجديد!',
  ]) {
    const res = classifyContent(text);
    assert.equal(res.priority, null, `unexpected flag for: ${text}`);
    assert.equal(res.blocked, false);
    assert.deepEqual(triageText(text), [null, null]);
  }
});

test('sexual and NSFW Arabic/Franco/English content is high-priority blocked', () => {
  for (const text of [
    'ابعتلي نودز دلوقتي',
    'عايز صور عارية',
    'send nudes please',
    'كلام جنسي',
    'سـكـسـي',
  ]) {
    const res = classifyContent(text);
    assert.equal(res.priority, 'high', `expected high for: ${text}`);
    assert.equal(res.reason, 'sexual');
    assert.equal(res.blocked, true);
  }
});

test('child safety, threats, links, and abuse classify accurately', () => {
  assert.equal(classifyContent('استغلال طفل').reason, 'child_safety');
  assert.equal(classifyContent('هقتلك لو ما رديتش').reason, 'safety_indicator');
  assert.equal(classifyContent('تواصل معايا على 01012345678').reason, 'contact_or_link');
  assert.equal(classifyContent('انت غبي وحمار').reason, 'abuse_indicator');
});

test('optional AI screening falls back safely to deterministic rules when disabled', async () => {
  const clean = await screenWithOptionalAi('صباح الخير يا صديقي', {});
  assert.equal(clean.source, 'rules');
  assert.equal(clean.priority, null);

  const flagged = await screenWithOptionalAi('send nudes', { AI_TRIAGE_ENABLED: '1' });
  assert.equal(flagged.source, 'rules');
  assert.equal(flagged.reason, 'sexual');
});
