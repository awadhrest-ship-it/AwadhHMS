/** Phase 15.2 Owner Dashboard: read-only, built on the source modules' own records and services. */
const { SELLABLE_STATUSES } = require('../config/permissions');
const { Room, Reservation, Complaint, MaintenanceIssue, Attendance, Expense, RestaurantBill } = require('../models');
const revenue = require('./finance/revenue');
const cash = require('./finance/cash');
const alerts = require('./inventory/alerts');
const { toDate, todayStr, startOfIstDay } = require('../utils/dates');

async function ownerDashboard(req) {
  const day = todayStr(), date = toDate(day), month = `${day.slice(0, 7)}-01`;
  const [today, mtd, rooms, arrivals, departures, restaurant, expenses, complaints, maintenance, stock, attendance, closing] = await Promise.all([
    revenue.overview(req, { from: day, to: day }),
    revenue.overview(req, { from: month, to: day }),
    Room.find({ active: true }).select('status').lean(),
    Reservation.find({ checkIn: date, status: { $ne: 'Cancelled' } }).populate('guest', 'firstName lastName').populate('room', 'roomNumber').lean(),
    Reservation.find({ checkOut: date, status: { $in: ['Checked In', 'Checked Out'] } }).populate('guest', 'firstName lastName').populate('room', 'roomNumber').lean(),
    RestaurantBill.find({ status: 'Final', settlement: { $ne: 'No charge' }, finalisedAt: { $gte: startOfIstDay() } }).select('totalMinor').lean(),
    Expense.find({ status: { $in: ['Approved', 'Paid'] }, expenseDate: date }).select('amountMinor').lean(),
    Complaint.find({ status: { $in: ['Open', 'In Progress'] } }).sort({ createdAt: -1 }).lean(),
    MaintenanceIssue.find({ status: { $nin: ['Verified', 'Cancelled'] } }).sort({ createdAt: -1 }).lean(),
    alerts.currentAlerts(),
    Attendance.aggregate([{ $match: { date: day } }, { $group: { _id: '$status', count: { $sum: 1 } } }]),
    cash.closingReport(req, { from: day, to: day }),
  ]);
  const sellable = rooms.filter((r) => SELLABLE_STATUSES.includes(r.status)).length;
  const occupied = rooms.filter((r) => r.status === 'Occupied').length;
  const total = (a, k) => a.reduce((s, x) => s + (x[k] || 0), 0);
  return {
    date: day, generatedAt: new Date(), basisNote: today.basisNote,
    todayRevenue: today.totals.netCollectionsMinor / 100,
    monthlyRevenue: mtd.totals.netCollectionsMinor / 100,
    occupancy: { occupied, sellable, percent: sellable ? Math.round((occupied / sellable) * 1000) / 10 : 0 },
    availableRooms: rooms.filter((r) => ['Available', 'Vacant & Clean'].includes(r.status)).length,
    arrivals, departures,
    restaurantSales: total(restaurant, 'totalMinor') / 100,
    barSales: today.chargesRaised.bar.totalMinor / 100,
    expenses: total(expenses, 'amountMinor') / 100,
    pendingPayments: today.outstanding,
    monthByDepartment: mtd.byDepartment,
    complaints, maintenance, lowStock: stock.low, attendance,
    cashMismatch: closing.totals,
  };
}
module.exports = { ownerDashboard };
