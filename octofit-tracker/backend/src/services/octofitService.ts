import { Activity, Team, User, Workout } from '../models/index.js';
import mongoose from 'mongoose';

function httpError(status: number, message: string) {
  return Object.assign(new Error(message), { status });
}

function isPositiveInteger(value: unknown): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value > 0;
}

export async function listActivities() {
  return Activity.find().lean();
}

export async function createActivity(input: unknown) {
  if (!input || typeof input !== 'object') throw httpError(400, 'Activity data is required');
  const data = input as { userId?: unknown; teamId?: unknown; type?: unknown; minutes?: unknown };
  if (
    typeof data.userId !== 'string' ||
    typeof data.teamId !== 'string' ||
    typeof data.type !== 'string' ||
    !data.type.trim() ||
    !isPositiveInteger(data.minutes)
  ) throw httpError(400, 'Valid userId, teamId, type, and minutes are required');
  if (!mongoose.isValidObjectId(data.userId) || !mongoose.isValidObjectId(data.teamId)) {
    throw httpError(400, 'userId and teamId must be well-formed ObjectIds');
  }

  const [user, team] = await Promise.all([
    User.findById(data.userId).lean(),
    Team.findById(data.teamId).lean(),
  ]);
  if (!user) throw httpError(404, 'User not found');
  if (!team) throw httpError(404, 'Team not found');

  const activity = await Activity.create({
    user: user._id,
    team: team._id,
    type: data.type.trim(),
    minutes: data.minutes,
    points: data.minutes,
    occurredAt: new Date(),
  });
  return activity.toObject();
}

export async function listTeams() {
  return Team.find().lean();
}

export async function createTeam(input: unknown) {
  if (!input || typeof input !== 'object') throw httpError(400, 'Team data is required');
  const data = input as { name?: unknown; mascot?: unknown; members?: unknown };
  if (typeof data.name !== 'string' || !data.name.trim()) throw httpError(400, 'Team name is required');

  const members = Array.isArray(data.members) ? data.members : [];
  if (members.some((member) => typeof member !== 'string' || !mongoose.isValidObjectId(member))) {
    throw httpError(400, 'Team members must be well-formed ObjectIds');
  }
  const team = await Team.create({
    name: data.name.trim(),
    mascot: typeof data.mascot === 'string' ? data.mascot.trim() : '',
    members,
  });
  return team.toObject();
}

export async function getLeaderboard() {
  const totals = await Activity.aggregate<{ _id: mongoose.Types.ObjectId; totalPoints: number }>([
    { $group: { _id: '$team', totalPoints: { $sum: '$points' } } },
    { $sort: { totalPoints: -1 } },
  ]);
  const teams = await Team.find({
    _id: { $in: totals.map((entry) => entry._id) },
  }).lean();
  const names = new Map(teams.map((team) => [team._id.toString(), team.name]));

  return totals
    .map((entry, index) => ({
      teamName: names.get(entry._id.toString()) ?? 'Unknown team',
      totalPoints: entry.totalPoints,
      rank: index + 1,
    }))
    .filter((entry) => entry.teamName !== 'Unknown team');
}

export async function suggestWorkouts(_userEmail: string) {
  const user = await User.findOne({ email: _userEmail }).lean();
  if (!user) throw httpError(404, 'User not found');

  const recent = await Activity.findOne({ user: user._id }).sort({ occurredAt: -1 }).lean();
  const recentActivity = typeof recent?.type === 'string' ? recent.type : '';
  const goal = typeof user.fitnessGoal === 'string' ? user.fitnessGoal : '';
  const focus = recentActivity === 'run' || recentActivity === 'walk' ? 'endurance'
    : recentActivity === 'strength' ? 'strength'
    : goal;

  const workouts = await Workout.find().lean();
  const match = workouts.find((workout) => workout.focus === focus)
    ?? workouts.find((workout) => workout.focus === goal)
    ?? workouts[0];
  if (!match) return [];

  const reason = recentActivity
    ? `Matches ${recentActivity} activity and your ${goal || focus} fitness goal`
    : `Matches your ${goal || focus} fitness goal`;
  return [{ ...match, reason }];
}

export { User };
