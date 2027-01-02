/** Phone sign-in helpers. Numbers are stored as typed and compared in one canonical form, so "+91 98765-43210", "098765 43210" and "9876543210" are the same number. */
function phoneKey(value) {
  const s = String(value || '').trim();
  if (!/^\+?[\d\s().-]+$/.test(s)) return null;                         // letters, "/", "," (two numbers in one box) are not one phone number
  let d = s.replace(/\D/g, '');
  if (d.startsWith('00')) d = d.slice(2);
  if (d.length === 12 && d.startsWith('91')) d = d.slice(2);             // India country code
  else if (d.length === 11 && d.startsWith('0')) d = d.slice(1);         // trunk prefix
  return d.length >= 10 && d.length <= 15 ? d : null;
}

/** Active logins holding this number. Compared in code so numbers saved before phone sign-in existed work without a data migration. */
async function usersWithPhone(User, value, exceptId) {
  const key = phoneKey(value); if (!key) return [];
  const rows = await User.find({ active: true, phone: { $nin: [null, ''] } }).select('name phone').lean();
  return rows.filter((u) => phoneKey(u.phone) === key && String(u._id) !== String(exceptId || ''));
}
module.exports = { phoneKey, usersWithPhone };