const bcrypt = require('bcryptjs');
const { z } = require('zod');
const { User } = require('../models');
const { signToken } = require('../middleware/auth');
const { audit } = require('../services/audit');
const { ApiError } = require('../utils/ApiError');
const { wrap, parse } = require('../utils/wrap');
const { usersWithPhone } = require('../utils/phone');

const shape = (u) => ({ id: u._id, name: u.name, email: u.email, department: u.department, role: { id: u.role._id, key: u.role.key, name: u.role.name, crossDepartment: u.role.crossDepartment }, permissions: u.role.permissions });

exports.login = wrap(async (req, res) => {
  const { email, phone, password } = parse(z.object({ email: z.string().email().optional(), phone: z.string().max(30).optional(), password: z.string().min(1) })
    .refine((v) => v.email || v.phone, { message: 'Enter your email or phone number', path: ['email'] }), req.body);
  let filter = email && { email: email.toLowerCase() };
  if (!filter) { const found = await usersWithPhone(User, phone); if (found.length === 1) filter = { _id: found[0]._id }; }   // a number shared by two logins cannot identify anyone
  const user = filter && await User.findOne(filter).select('+password').populate('role');
  if (!user || !user.active || !(await bcrypt.compare(password, user.password))) throw new ApiError(401, `Invalid ${email ? 'email' : 'phone number'} or password`);
  user.lastLoginAt = new Date(); await user.save();
  req.user = user;
  await audit(req, { action: 'login', module: 'Auth', entity: 'User', entityId: user._id, entityLabel: user.email });
  res.json({ success: true, token: signToken(user), user: shape(user) });
});
exports.me = wrap(async (req, res) => res.json({ success: true, user: shape(req.user) }));
exports.logout = wrap(async (req, res) => {
  await audit(req, { action: 'logout', module: 'Auth', entity: 'User', entityId: req.user._id, entityLabel: req.user.email });
  res.json({ success: true }); // JWT is stateless; the client discards the token.
});
exports.shape = shape;