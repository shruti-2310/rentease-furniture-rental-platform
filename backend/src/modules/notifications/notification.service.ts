import type { ClientSession, Types } from 'mongoose';
import { Notification, type NotificationType } from '../engagement/engagement.models';
import { User } from '../users/user.models';
import { sendMail } from '../../utils/mailer';

export interface NotifyInput {
  user: Types.ObjectId | string;
  type: NotificationType;
  title: string;
  body?: string;
  link?: string;
  /** Also send an email (respects the user's email preference). */
  email?: boolean;
}

/**
 * Creates in-app notifications (inside the caller's transaction when given) and
 * queues optional emails after the write. Email sending is best-effort.
 */
export async function notify(inputs: NotifyInput | NotifyInput[], session?: ClientSession) {
  const list = Array.isArray(inputs) ? inputs : [inputs];
  if (list.length === 0) return;
  await Notification.insertMany(
    list.map((n) => ({ user: n.user, type: n.type, title: n.title, body: n.body ?? '', link: n.link })),
    { session },
  );

  const emailTargets = list.filter((n) => n.email);
  if (emailTargets.length === 0) return;
  const send = async () => {
    const users = await User.find({ _id: { $in: emailTargets.map((n) => n.user) } }, { email: 1, name: 1, notificationPrefs: 1 }).lean();
    const byId = new Map(users.map((u) => [String(u._id), u]));
    for (const n of emailTargets) {
      const u = byId.get(String(n.user));
      if (!u || u.notificationPrefs?.email === false) continue;
      await sendMail({ to: u.email, subject: n.title, text: `Hi ${u.name},\n\n${n.body ?? n.title}\n\n— RentEase` });
    }
  };
  // Fire after the surrounding transaction has had a chance to commit.
  setImmediate(() => void send());
}
