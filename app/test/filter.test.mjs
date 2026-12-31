import test from 'node:test';
import assert from 'node:assert/strict';
import { screen, matchesHidden } from '../worker/filter.mjs';
const is = (action, list) => { for (const t of list) assert.equal(screen(t).action, action, t); };

test('ordinary Egyptian messages get through', () => is('ok', [
  'إنت جنسيتك إيه؟', 'خد نفس عميق من صدرك', 'بحب الزبادي والمكسرات', 'عندي كلب اسمه ركس', 'الفيلم ده تافه بس ضحكني', 'نيكول كيدمان حلوة',
  'كان نفسي أقولك إني معجب بيك من سنة تالتة', 'هو إنت لسه زعلان مني؟', 'رقم ١٢ أحسن لاعيب', 'اتخرجت سنة 2019 ولا 2020؟', 'you looked great in class today', 'خولان دي فين؟',
]));
test('solicitation, threats and child abuse never arrive', () => is('block', ['ابعتيلي صورك عريانة', 'هفضحك وهنزل صورك', 'سكـــس', 'send   nudes!!', 'kill yourself', 'روحي انتحري', 'والسكس']));
test('insults, links and numbers go to the filtered folder', () => is('filter', ['يا ابن الكلب', 'يا متخلفة', 'كلمني على 0100 123 4567', '٠١٠٠١٢٣٤٥٦٧', 'شوف https://x.example', 'ادخل free-gifts.xyz', 'you bitch']));
test('someone in distress is heard, not blocked', () => is('care', ['أنا بفكر أنتحر', 'نفسي أموت', 'i want to die']));
test('hidden words match the word, with or without ال', () => {
  assert.equal(matchesHidden('شفت الأهلي امبارح؟', ['أهلي']), true);
  assert.equal(matchesHidden('أهليتك للقرار', ['أهلي']), false);
  assert.equal(matchesHidden('أي حاجة', []), false);
});

test('staff can allow a built-in word and stop setting links aside, but never a threat', () => {
  assert.equal(screen('احا').action, 'filter');
  assert.equal(screen('احا', { allowWords: ['احا'] }).action, 'ok');
  assert.equal(screen('هقتلك', { allowWords: ['هقتلك'] }).action, 'block');
  assert.equal(screen('شوف example.com', { filterLinks: false }).action, 'ok');
  assert.equal(screen('01012345678', { filterNumbers: false }).action, 'ok');
});
