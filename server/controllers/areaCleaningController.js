const { z } = require('zod');
const { wrap, parse } = require('../utils/wrap');
const { notFound } = require('../utils/ApiError');
const svc = require('../services/areaCleaning');

const oid = z.string().regex(/^[a-f\d]{24}$/i, 'Invalid id');
const id = (req) => { if (!oid.safeParse(req.params.id).success) throw notFound('Not found'); return req.params.id; };
const name = (req) => parse(z.object({ name: z.string().trim().min(2).max(60) }), req.body).name;
const send = (fn, status = 200) => wrap(async (req, res) => res.status(status).json({ success: true, data: await fn(req) }));

exports.areas = send(() => svc.listAreas());
exports.addArea = send((req) => svc.addArea(req, name(req)), 201);
exports.renameArea = send((req) => svc.renameArea(req, id(req), name(req)));
exports.removeArea = send((req) => svc.removeArea(req, id(req)));
exports.staff = send((req) => svc.staff(req));
exports.list = send(() => svc.list());
exports.assign = send((req) => svc.assign(req, parse(z.object({ area: oid, userId: oid, notes: z.string().trim().max(300).optional() }), req.body)), 201);
exports.cancel = send((req) => svc.cancel(req, id(req)));
exports.mine = send((req) => svc.mine(req));
exports.complete = send((req) => svc.complete(req, id(req)));