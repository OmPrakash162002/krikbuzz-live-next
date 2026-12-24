import mongoose from 'mongoose';
const { Schema, model } = mongoose;
export const User = model('User', new Schema({ email: { type: String, unique: true }, name: String, hash: String, role: { type: String, default: 'fan' } }));
const ball = new Schema({ matchId: String, seq: Number, innings: Number, over: Number, ballNo: Number, batter: String, bowler: String,
  runs: Number, offBat: Number, extra: String, wicket: Boolean, score: Number, wickets: Number, legal: Number,
  crease: [Number], end: Boolean, commentary: String, at: Number }, { versionKey: false });
ball.index({ matchId: 1, seq: 1 }, { unique: true });
ball.index({ matchId: 1, innings: 1, over: 1 });
export const Ball = model('Ball', ball);
const pred = new Schema({ matchId: String, user: Schema.Types.ObjectId, innings: Number, over: Number, bucket: String, points: { type: Number, default: null } });
pred.index({ matchId: 1, user: 1, innings: 1, over: 1 }, { unique: true }); // DB blocks double predictions
export const Prediction = model('Prediction', pred);
export const Chat = model('Chat', new Schema({ matchId: String, name: String, text: String, at: Number }));
