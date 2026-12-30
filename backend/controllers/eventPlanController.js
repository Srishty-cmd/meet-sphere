const mongoose = require('mongoose');
const Event = require('../models/Event');
const registrations = require('../utils/eventRegistrations');
const { isStaff, canManageResource } = require('../utils/roles');
const { hasGeminiKey, callGeminiChat, handleGeminiRouteError } = require('../utils/geminiClient');
const { KINDS, validateItems, demoProposal, buildPrompt, parseModelJson } = require('../utils/eventPlans');

async function loadManagedEvent(req, res) {
  if (!isStaff(req.user)) {
    res.status(403).json({ message: 'Only Core team members can plan events with AI' });
    return null;
  }
  const { eventId } = req.body ?? {};
  if (!mongoose.isObjectIdOrHexString(eventId)) {
    res.status(400).json({ message: 'Choose an event' });
    return null;
  }
  const event = await Event.findById(eventId);
  if (event?.cancelledAt || event?.archivedAt) { res.status(409).json({ message:'Event closed.' }); return null; }
  if (!event) {
    res.status(404).json({ message: 'Event not found' });
    return null;
  }
  if (!canManageResource(req.user, event)) {
    res.status(403).json({ message: 'Only the organizer or an admin can plan this event' });
    return null;
  }
  return event;
}

// Step 1: propose a plan from the event's real data. Nothing is saved.
const proposePlan = async (req, res) => {
  try {
    const event = await loadManagedEvent(req, res);
    if (!event) return;
    const { kind } = req.body;
    if (!KINDS.includes(kind)) return res.status(400).json({ message: 'Choose schedule or tasks' });

    const [details] = await registrations.publicEvents([event]);
    const start = new Date(event.date);
    const context = {
      title: event.title,
      category: event.category,
      location: event.location,
      description: String(event.description ?? '').slice(0, 1000),
      capacity: event.capacity ?? null,
      registered: details.participantCount,
      waitlistCount: details.waitlistCount,
      startHour: start.getUTCHours() === 0 && start.getUTCMinutes() === 0 ? 9 : start.getUTCHours(),
    };

    let items;
    let demo = false;
    if (hasGeminiKey()) {
      const reply = await callGeminiChat([{ role: 'user', content: buildPrompt(kind, context) }], { maxOutputTokens: 2048, json: true });
      items = validateItems(kind, parseModelJson(reply));
      if (!items) return res.status(502).json({ message: 'The AI returned a plan in an unexpected format. Please try again.' });
    } else {
      items = demoProposal(kind, context);
      demo = true;
    }
    return res.status(200).json({ kind, items, demo, basedOn: { registered: context.registered, capacity: context.capacity, waitlistCount: context.waitlistCount } });
  } catch (error) {
    return handleGeminiRouteError(error, res, 'Failed to propose a plan');
  }
};

// Step 2: the organizer reviewed the proposal. Validate again and save it.
const applyPlan = async (req, res) => {
  try {
    const event = await loadManagedEvent(req, res);
    if (!event) return;
    const { kind, items } = req.body;
    const clean = validateItems(kind, items);
    if (!clean) return res.status(400).json({ message: 'The plan has invalid items' });
    const result = await Event.updateOne({ _id: event._id, cancelledAt:null, archivedAt:null }, { $set: { [kind]: clean } });
    if (!result.matchedCount) return res.status(409).json({ message:'Event closed.' });
    return res.status(200).json({ kind, items: clean });
  } catch (error) {
    return res.status(500).json({ message: 'Failed to save the plan' });
  }
};

const getPlan = async (req, res) => {
  try {
    if (!isStaff(req.user) && req.user.role !== 'volunteer') {
      return res.status(403).json({ message: 'The task list is available to volunteers and staff' });
    }
    const event = await Event.findById(req.params.eventId).select('schedule tasks createdBy');
    if (!event) return res.status(404).json({ message: 'Event not found' });
    if (req.user.role === 'core' && !canManageResource(req.user, event) &&
        !await Event.exists({ _id: event._id, teamRequests: { $elemMatch: { user: req.user._id, kind: { $ne: 'volunteer' }, status: 'approved' } } })) {
      return res.status(403).json({ message: 'Join the event team to read its tasks.' });
    }
    return res.status(200).json({ schedule: event.schedule, tasks: event.tasks });
  } catch (error) {
    return res.status(500).json({ message: 'Failed to load the plan' });
  }
};

module.exports = { proposePlan, applyPlan, getPlan };
