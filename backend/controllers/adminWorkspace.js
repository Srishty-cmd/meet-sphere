const User = require('../models/User');
const Platform = require('../models/Platform');
const { Activity, record } = require('../utils/activity');

const defaults = { days:30,refresh:60,badge:true,unreadOnly:false };
const validDate = value => typeof value === 'string' && /^\d{4}-\d\d-\d\d$/.test(value)
  && Number.isFinite(Date.parse(value)) && new Date(value).toISOString().startsWith(value);
const literal = text => new RegExp(text.trim().replace(/[.*+?^${}()|[\]\\]/g,'\\$&'),'i');

async function activity(req,res) {
  res.set('Cache-Control','private, no-store');
  const { from='',to='',q='',actor='',type='',page='1' } = req.query;
  const accounts = { event:null,title:{ $in:['Account roles','Account status'] } };
  const types = {
    admin:{ $or:[{actorRole:'admin'},accounts] }, accounts,
    settings:{ event:null,title:'Platform settings' },
    events:{ event:{ $ne:null },reminder:{ $exists:false } },
    reminders:{ reminder:{ $exists:true } },
  };
  if (![from,to,q,actor,type,page].every(v => typeof v === 'string') ||
      q.length > 100 || actor.length > 100 || !/^[1-9]\d{0,6}$/.test(page) ||
      (type && !Object.hasOwn(types,type)) || (from && !validDate(from)) ||
      (to && !validDate(to)) || (from && to && from > to)) {
    return res.status(400).json({message:'Invalid activity filter.'});
  }
  const conditions = [];
  if (type) conditions.push(types[type]);
  if (q.trim()) conditions.push({ $or:[{title:literal(q)},{action:literal(q)}] });
  if (actor.trim()) conditions.push({actor:literal(actor)});
  if (from) conditions.push({createdAt:{ $gte:new Date(from) }});
  if (to) conditions.push({createdAt:{ $lt:new Date(Date.parse(to)+86400000) }});
  const filter = conditions.length ? { $and:conditions } : {};
  const size = 20;
  const [total,rows] = await Promise.all([
    Activity.countDocuments(filter),
    Activity.find(filter).select('event title actor actorRole action createdAt')
      .sort({createdAt:-1,_id:-1}).skip((Number(page)-1)*size).limit(size).lean(),
  ]);
  res.json({total,size,rows});
}

async function settings(req,res) {
  const [person,reminderHours] = await Promise.all([
    User.findById(req.user._id).select('adminPreferences').lean(), Platform.hours(),
  ]);
  res.set('Cache-Control','private, no-store').json({preferences:{...defaults,...person.adminPreferences},reminderHours});
}

async function preferences(req,res) {
  const { days,refresh,badge,unreadOnly } = req.body || {};
  if (![7,30,90].includes(days) || ![0,30,60,120].includes(refresh) ||
      typeof badge !== 'boolean' || typeof unreadOnly !== 'boolean') {
    return res.status(400).json({message:'Invalid dashboard preferences.'});
  }
  const values = {days,refresh,badge,unreadOnly};
  await User.updateOne({_id:req.user._id},{$set:{adminPreferences:values}});
  res.json(values);
}

async function reminders(req,res) {
  const { reminderHours } = req.body || {};
  if (![1,6,12,24].includes(reminderHours)) return res.status(400).json({message:'Invalid reminder window.'});
  const old = await Platform.findOneAndUpdate({_id:'platform'},{$set:{reminderHours}},
    {upsert:true,returnDocument:'before'});
  const previous = old?.reminderHours ?? 24;
  if (previous !== reminderHours) {
    await record({title:'Platform settings'},req.user,
      'Participant reminder window changed from '+previous+'h to '+reminderHours+'h',[]);
  }
  res.json({reminderHours});
}

module.exports = { activity, settings, preferences, reminders };
