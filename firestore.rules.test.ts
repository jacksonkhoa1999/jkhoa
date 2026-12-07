import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const rulesPath = path.resolve(process.cwd(), 'firestore.rules');
const blueprintPath = path.resolve(process.cwd(), 'firebase-blueprint.json');

const rulesContent = fs.readFileSync(rulesPath, 'utf8');
const blueprint = JSON.parse(fs.readFileSync(blueprintPath, 'utf8'));

test('firestore.rules enforces default-deny catch-all and rules_version 2', () => {
  assert.match(rulesContent, /rules_version\s*=\s*'2';/);
  assert.match(rulesContent, /match \/\{document=\*\*\}\s*\{\s*allow read, write: if false;\s*\}/);
});

test('all blueprint collections have explicit match blocks in firestore.rules', () => {
  const expectedMatchFragments = [
    'match /teachers/{teacherId}',
    'match /classes/{classId}',
    'match /students/{studentId}',
    'match /questions/{questionId}',
    'match /vocabSets/{setId}',
    'match /assignments/{assignmentId}',
    'match /studentAccess/{accessKey}',
    'match /classroomBundles/{bundleId}',
  ];
  for (const fragment of expectedMatchFragments) {
    assert.ok(rulesContent.includes(fragment), `Missing match block: ${fragment}`);
  }
  assert.equal(Object.keys(blueprint.firestore).length, expectedMatchFragments.length);
});

test('Dirty Dozen #1 & #2: unauthenticated list scraping is forbidden on all collections', () => {
  const listRules = [...rulesContent.matchAll(/allow list:\s*if\s*([^;]+);/g)].map((m) => m[1]);
  assert.ok(listRules.length >= 8);
  for (const cond of listRules) {
    assert.ok(cond.includes('isVerifiedUser()'), `List rule missing isVerifiedUser(): ${cond}`);
    assert.ok(cond.includes('resource.data.ownerId == request.auth.uid'), `List rule missing ownerId filter: ${cond}`);
  }
});

test('Dirty Dozen #7: admin rule strictly mandates email_verified == true', () => {
  assert.match(rulesContent, /function isVerifiedUser\(\)\s*\{\s*return isSignedIn\(\) && request\.auth\.token\.email_verified == true;\s*\}/);
  assert.match(rulesContent, /function isAdmin\(\)\s*\{\s*return isVerifiedUser\(\) && request\.auth\.token\.email == 'jacksonkhoa1999@gmail\.com';\s*\}/);
});

test('Dirty Dozen #4, #5, #9, #10, #11: updates enforce validation helper, affectedKeys().hasOnly, immutability, and server time', () => {
  const updateBlocks = [...rulesContent.matchAll(/allow update:\s*if\s*([\s\S]*?);/g)].map((m) => m[1]);
  assert.equal(updateBlocks.length, 8);
  for (const block of updateBlocks) {
    assert.match(block, /isValid\w+\(incoming\(\)/, 'Update block missing validation blueprint call');
    assert.ok(block.includes('incoming().ownerId == existing().ownerId'), 'Update block missing ownerId immutability');
    assert.ok(block.includes('incoming().createdAt == existing().createdAt'), 'Update block missing createdAt immutability');
    assert.ok(block.includes('incoming().updatedAt == request.time'), 'Update block missing server updatedAt check');
    assert.ok(block.includes('affectedKeys().hasOnly('), 'Update block missing affectedKeys().hasOnly');
  }
});

test('Dirty Dozen #8 & #12: ID validation and Master Gate parent check enforced', () => {
  assert.match(rulesContent, /function isValidId\(id\)\s*\{[^}]*id\.size\(\) <= 128[^}]*id\.matches\('\^\[a-zA-Z0-9_\\\\-\]\+\$'\)/);
  assert.match(rulesContent, /function isValidAccessKey\(id\)\s*\{[^}]*id\.size\(\) == 64[^}]*id\.matches\('\^\[a-f0-9\]\+\$'\)/);
  assert.match(rulesContent, /function isTeacherWorkspaceOwner\(teacherId\)[\s\S]*exists\(\/databases\/\$\(database\)\/documents\/teachers\/\$\(teacherId\)\)/);
});
