import assert from 'node:assert/strict';
import test from 'node:test';
import { accessChanges, accessMembers } from '../src/account/service.js';

test('renders only public names and HAL targets from the access collection', () => {
  const collection = {
    url: 'https://radio.example/api/v1/access/api-keys/',
    body: { _embedded: { items: [{ name: 'Logging app', secret: 'private', _links: {
      self: { href: 'https://radio.example/api/v1/access/api-keys/opaque/' },
    } }, { name: 'Unlinked item' }] } },
  };
  const api = { links: (resource, relation) => [resource.body._links?.[relation]?.href].filter(Boolean) };
  assert.deepEqual(accessMembers(api, collection, 'name'), [
    { name: 'Logging app', target: 'https://radio.example/api/v1/access/api-keys/opaque/' },
  ]);
});

test('a profile edit carries public role assignments without rewriting either secret', () => {
  const draft = { roles: ['role-id'], role_groups: [], mailbox: { number: '8421', callsign: 'N0CALL' } };
  assert.deepEqual(accessChanges(draft, { password: '', pin: '••••••••' }), draft);
  assert.deepEqual(accessChanges(draft, { password: 'replacement', pin: '9876' }), {
    ...draft, password: 'replacement', mailbox: { ...draft.mailbox, pin: '9876' },
  });
});

test('clearing a mailbox association is an explicit profile mutation', () => {
  assert.deepEqual(accessChanges({ mailbox: null }, { password: '', pin: '' }), { mailbox: null });
});
