const { spawnSync } = require('child_process');
const path = require('path');
const request = require('supertest');
const app = require('../src/app');
const ServiceRequest = require('../src/models/ServiceRequest');
const { STATUSES, canTransition } = require('../src/utils/workflow');
const { connectTestDb, clearDb, disconnectTestDb, createUser, tokenFor } = require('./helpers');

let admin, owner, other;

const as = (user) => ({ Authorization: `Bearer ${tokenFor(user)}` });
const make = (fields = {}) =>
  ServiceRequest.create({
    createdBy: owner._id, category: 'Library', description: 'Need a journal', ...fields,
  });

beforeAll(connectTestDb);
beforeEach(async () => {
  await clearDb();
  admin = await createUser({ email: 'admin@test.edu', role: 'admin' });
  owner = await createUser({ email: 'owner@test.edu' });
  other = await createUser({ email: 'other@test.edu' });
});
afterAll(disconnectTestDb);

describe('administrator routes', () => {
  test('students get 403 and nothing changes', async () => {
    const doc = await make();
    const status = await request(app).patch(`/api/requests/${doc.id}/status`).set(as(owner)).send({ status: 'Assigned' });
    const assign = await request(app).patch(`/api/requests/${doc.id}/assign`).set(as(owner)).send({ assignedTo: 'Desk' });
    const stats = await request(app).get('/api/requests/stats/unresolved-by-category').set(as(owner));
    expect([status.status, assign.status, stats.status]).toEqual([403, 403, 403]);
    expect((await ServiceRequest.findById(doc.id)).status).toBe('Submitted');
  });

  test('statistics count open requests only', async () => {
    for (const status of STATUSES) await make({ status });
    await make({ category: 'Facilities' });
    await make({ category: 'Transport', status: 'Closed' });
    const res = await request(app).get('/api/requests/stats/unresolved-by-category').set(as(admin));
    expect(res.body).toEqual({
      data: [{ category: 'Facilities', count: 1 }, { category: 'Library', count: 3 }],
    });
  });
});

describe('access to one request', () => {
  test('owner and admin can read it, another student cannot', async () => {
    const url = `/api/requests/${(await make()).id}`;
    expect((await request(app).get(url).set(as(owner))).status).toBe(200);
    expect((await request(app).get(url).set(as(admin))).status).toBe(200);
    const res = await request(app).get(url).set(as(other));
    expect(res.status).toBe(403);
    expect(res.body.request).toBeUndefined();
  });
});

describe('request life cycle', () => {
  test('only the next status is accepted', () => {
    for (const [i, from] of STATUSES.entries()) {
      for (const [j, to] of STATUSES.entries()) {
        expect([from, to, canTransition(from, to)]).toEqual([from, to, j === i + 1]);
      }
    }
  });

  test('the API rejects a skipped step and accepts every single step', async () => {
    const url = `/api/requests/${(await make()).id}`;
    expect((await request(app).patch(`${url}/status`).set(as(admin)).send({ status: 'Closed' })).status).toBe(400);
    expect((await request(app).patch(`${url}/assign`).set(as(admin)).send({ assignedTo: 'Desk' })).status).toBe(200);
    for (const status of STATUSES.slice(2)) {
      expect((await request(app).patch(`${url}/status`).set(as(admin)).send({ status })).status).toBe(200);
    }
  });
});

describe('user responses', () => {
  test('never contain the password hash', async () => {
    const account = { name: 'New', email: 'new@test.edu', password: 'secret123' };
    const register = await request(app).post('/api/auth/register').send(account);
    const login = await request(app).post('/api/auth/login').send(account);
    const me = await request(app).get('/api/auth/me').set('Authorization', `Bearer ${login.body.token}`);
    for (const res of [register, login, me]) {
      expect(res.body.user.email).toBe(account.email);
      expect(res.body.user).not.toHaveProperty('password');
    }
  });
});

describe('error responses', () => {
  const onlyMessage = { message: expect.any(String) };

  test('an id that is not valid gives 400 on every route', async () => {
    const url = '/api/requests/not-an-id';
    const replies = [
      await request(app).get(url).set(as(admin)),
      await request(app).put(url).set(as(admin)).send({ priority: 'Low' }),
      await request(app).delete(url).set(as(admin)),
      await request(app).patch(`${url}/status`).set(as(admin)).send({ status: 'Assigned' }),
      await request(app).patch(`${url}/assign`).set(as(admin)).send({ assignedTo: 'Desk' }),
    ];
    for (const res of replies) {
      expect(res.status).toBe(400);
      expect(res.body).toEqual(onlyMessage);
    }
  });

  test('a description over the limit gives 400', async () => {
    const res = await request(app).post('/api/requests').set(as(owner))
      .send({ category: 'Library', description: 'x'.repeat(1001) });
    expect(res.status).toBe(400);
    expect(res.body).toEqual(onlyMessage);
  });

  test('broken JSON gives 400 without a stack trace', async () => {
    const res = await request(app).post('/api/auth/login').set('Content-Type', 'application/json').send('{bad');
    expect(res.status).toBe(400);
    expect(res.body).toEqual(onlyMessage);
  });

  test('an unexpected error gives 500 and hides the details', async () => {
    const log = jest.spyOn(console, 'error').mockImplementation(() => {});
    const find = jest.spyOn(ServiceRequest, 'findById').mockRejectedValue(new Error('db password is hunter2'));
    const res = await request(app).get(`/api/requests/${admin.id}`).set(as(admin));
    find.mockRestore();
    log.mockRestore();
    expect(res.status).toBe(500);
    expect(res.body).toEqual({ message: 'Internal server error' });
  });
});

test('models load without Mongoose warnings', () => {
  const root = path.join(__dirname, '..');
  const { status, stderr } = spawnSync(process.execPath, ['-e', "require('./src/app')"], { cwd: root, encoding: 'utf8' });
  expect(status).toBe(0);
  expect(stderr).toBe('');
});
