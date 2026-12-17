import { test } from 'node:test';
import eq from 'node:assert/strict';
import { correct } from './spelling.js';
const fix = s => correct(s).text;

test('fixes the typos kids make, and keeps capitals', () => {
  const pairs = { 'Socil Studyes Test': 'Social Studies Test', 'Sciense tset': 'Science test', 'mathh test': 'math test', 'SOCER practce': 'SOCCER practice',
    'homwork, libary & histroy!': 'homework, library & history!', 'Wensday': 'Wednesday', 'piano leson': 'piano lesson', 'reserch paper': 'research paper',
    'studdy for tst': 'study for test', 'swiming': 'swimming', 'basktball game': 'basketball game', 'dentest apointment': 'dentist appointment',
    "Grandma's brithday": "Grandma's birthday", "my freind's party": "my friend's party", 'tommorow': 'tomorrow', 'teh feild trip': 'the field trip',
    'spanich quizz': 'spanish quiz', 'scool projct': 'school project', 'geografy': 'geography', 'vocabulery': 'vocabulary', 'haloween': 'halloween', 'presantation': 'presentation' };
  for (const [from, to] of Object.entries(pairs)) eq.equal(fix(from), to);
  eq.deepEqual(correct('Maht').fixes, [['Maht', 'Math']]);
});

test('leaves names and real words alone', () => {
  for (const s of ['Grace', 'Marcus', 'Marc', 'Priya', 'Noah', 'Aiden', 'Jayden', 'Hailey', 'Christian', 'Christina', 'Tristan', 'Monica', 'Grandpa', 'Grandma',
    'practise', 'tests', 'dentists', 'holidays', 'worksheets', 'heading', 'protect', 'convert', 'trail', 'beach', 'TRIP! TRIP! TRIP', 'constructor', 'ELA', 'gym', 'PE', 'Minecraft', "Sam's party", '', '123'])
    eq.equal(fix(s), s);
});

test('a word the child put back stays', () => eq.equal(correct('Sciense', new Set(['sciense'])).text, 'Sciense'));
