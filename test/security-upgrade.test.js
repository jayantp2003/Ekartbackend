const assert = require('node:assert/strict');
const { test } = require('node:test');
const { once } = require('node:events');
const express = require('express');
const mongoose = require('mongoose');
const bcrypt = require('bcryptjs');
const User = require('../models/User');

test('Mongoose save middleware hashes passwords before persistence', async (t) => {
  let persisted;
  t.mock.method(User.collection, 'insertOne', async (document) => {
    persisted = document;
    return { acknowledged: true, insertedId: document._id };
  });
  const user = new User({ username: 'Test User', email: 'test@example.invalid', password: 'local-test-password' });
  await user.save();
  assert.ok(persisted);
  assert.notEqual(persisted.password, 'local-test-password');
  assert.equal(await bcrypt.compare('local-test-password', persisted.password), true);
});

test('backend starts with the updated dependencies and serves HTTP routes', async (t) => {
  // Do not connect to MongoDB or Stripe; use only loopback and dummy values.
  const prior = process.env.STRIPE_SECRET_KEY;
  process.env.STRIPE_SECRET_KEY = 'sk_test_local_dummy';
  t.after(() => { if (prior === undefined) delete process.env.STRIPE_SECRET_KEY; else process.env.STRIPE_SECRET_KEY = prior; });
  t.mock.method(mongoose, 'connect', async () => mongoose);
  const originalListen = express.application.listen;
  let server;
  t.mock.method(express.application, 'listen', function () {
    server = originalListen.call(this, 0, '127.0.0.1');
    return server;
  });
  require('../index');
  t.after(() => new Promise((resolve) => server.close(resolve)));
  if (!server.listening) await once(server, 'listening');
  const base = `http://127.0.0.1:${server.address().port}`;
  const root = await fetch(base + '/');
  assert.equal(root.status, 200);
  assert.equal(await root.text(), 'Welcome to EKart!');
  const login = await fetch(base + '/user/login', { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{}' });
  assert.equal(login.status, 400);
  assert.equal((await login.json()).message, 'All fields are required');
});
