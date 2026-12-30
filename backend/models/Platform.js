const mongoose = require('mongoose');

const schema = new mongoose.Schema({
  _id:String,
  reminderHours:{ type:Number, enum:[1,6,12,24] },
});

schema.statics.hours = async function () {
  return (await this.findById('platform').lean())?.reminderHours ?? 24;
};

module.exports = mongoose.model('Platform',schema);
