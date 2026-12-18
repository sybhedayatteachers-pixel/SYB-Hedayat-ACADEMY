// Self-test for the duplicate phone hint (no credentials).
// Run: node scripts/phone-duplicate-selftest.mjs
import assert from 'node:assert/strict';
import { findDuplicatePhoneOwner, looksLikeSamePersonName } from '../src/lib/dailyWhatsApp.js';

const baseData = () => ({
  students: [],
  demos: [],
  leads: [],
  intake: [],
  teachers: [],
});

const NUMBER = '0300-3640124';

// --- the same person's own records are never a duplicate of themselves ---
assert.equal(looksLikeSamePersonName('Ayesha Hurrain', 'Ayesha Hurrain'), true);
assert.equal(looksLikeSamePersonName('Ayesha Hurrain', 'Ayesha Hurrien'), true, 'spelling variant');
assert.equal(looksLikeSamePersonName('Ayesha Khan', 'Ayesha Malik'), false);
assert.equal(looksLikeSamePersonName('Sara Hurrien', 'Ayesha Hurrain'), false);
assert.equal(looksLikeSamePersonName('', 'Ayesha Hurrain'), false);

// Exact same name in the demo and the student being edited -> no warning.
{
  const data = baseData();
  data.demos.push({ id: 'D-1', name: 'Ayesha Hurrain', whatsapp: NUMBER, status: 'Done' });
  const owner = findDuplicatePhoneOwner(data, NUMBER, { id: 'S-1', name: 'Ayesha Hurrain' });
  assert.equal(owner, null);
}

// Spelling variant (Ayesha Hurrien in the demo) -> still no warning.
{
  const data = baseData();
  data.demos.push({ id: 'D-1', name: 'Ayesha Hurrien', whatsapp: NUMBER, status: 'Done' });
  const owner = findDuplicatePhoneOwner(data, NUMBER, { id: 'S-1', name: 'Ayesha Hurrain' });
  assert.equal(owner, null);
}

// Linked records (sourceDemoId) are the same person even with a different name.
{
  const data = baseData();
  data.demos.push({ id: 'D-1', name: 'A H', whatsapp: NUMBER, status: 'Done' });
  const owner = findDuplicatePhoneOwner(data, NUMBER, {
    id: 'S-1',
    name: 'Ayesha Hurrain',
    sourceDemoId: 'D-1',
  });
  assert.equal(owner, null);
}

// ...and the link works in the other direction (editing the demo, student linked).
{
  const data = baseData();
  data.students.push({ id: 'S-1', name: 'A H', whatsapp: NUMBER, sourceDemoId: 'D-1' });
  const owner = findDuplicatePhoneOwner(data, NUMBER, { id: 'D-1', name: 'Ayesha Hurrien' });
  assert.equal(owner, null);
}

// Lead linked to a demo -> no warning both ways.
{
  const data = baseData();
  data.leads.push({ id: 'L-1', name: 'Ayesha H', whatsapp: NUMBER, demoId: 'D-1' });
  assert.equal(findDuplicatePhoneOwner(data, NUMBER, { id: 'D-1', name: 'Ayesha Hurrien' }), null);
  assert.equal(findDuplicatePhoneOwner(data, NUMBER, { id: 'L-1', name: 'Ayesha Hurrien' }), null);
}

// --- a genuinely different person sharing the number is still reported ---
{
  const data = baseData();
  data.students.push({ id: 'S-2', name: 'Bilal Khan', whatsapp: '+92 300 3640124', status: 'Enrolled' });
  const owner = findDuplicatePhoneOwner(data, NUMBER, { id: 'S-1', name: 'Ayesha Hurrain' });
  assert.equal(owner?.name, 'Bilal Khan');
  assert.equal(owner?.collection, 'students');
}

// Same first name but clearly another surname -> reported.
{
  const data = baseData();
  data.demos.push({ id: 'D-2', name: 'Ayesha Malik', whatsapp: NUMBER, status: 'Scheduled' });
  const owner = findDuplicatePhoneOwner(data, NUMBER, { id: 'S-1', name: 'Ayesha Khan' });
  assert.equal(owner?.name, 'Ayesha Malik');
}

// Different number -> no warning.
{
  const data = baseData();
  data.students.push({ id: 'S-2', name: 'Bilal Khan', whatsapp: '0321-1112223' });
  assert.equal(findDuplicatePhoneOwner(data, NUMBER, { id: 'S-1', name: 'Ayesha Hurrain' }), null);
}

// Too short to compare -> no warning.
assert.equal(findDuplicatePhoneOwner(baseData(), '12345', { id: 'S-1', name: 'A' }), null);

// Legacy string excludeId keeps working.
{
  const data = baseData();
  data.students.push({ id: 'S-9', name: 'Ayesha Hurrain', whatsapp: NUMBER });
  assert.equal(findDuplicatePhoneOwner(data, NUMBER, 'S-9'), null);
  assert.equal(findDuplicatePhoneOwner(data, NUMBER, 'S-1')?.id, 'S-9');
}

console.log('phone-duplicate-selftest: all checks passed');
