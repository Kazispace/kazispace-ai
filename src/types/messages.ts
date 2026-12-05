/**
 * Messages (KAZI-1603; kazispace-ui `docs/patterns/messages.md`, Data). The client contract (2.1.0) does not
 * describe these response bodies yet; the fields here are the ones the spec's Data section lists.
 */
export interface MessagesSummary {
  system: { unread: number };
  feedback: { unread: number };
  community: { unread: number; hot_new: boolean };
  /** The three counts added up: the navigation item's dot. */
  total_unread: number;
}

/** The kind of the spec's table: the server's `category` field. An app does not branch on `kind`. */
export type SystemMessageCategory = 'learning' | 'reward' | 'activity' | 'announcement' | 'security' | 'account';

export interface SystemMessage {
  /** A whole number: the server's ids are integers, in its answers, in `ids` and in the path. */
  id: number;
  /** A value this app does not know is drawn as an announcement. */
  category: SystemMessageCategory | (string & {});
  title: string;
  body: string | null;
  /** An app path, or null. Only the paths in `systemMessageDestination` are destinations. */
  link: string | null;
  read: boolean;
  deletable: boolean;
  created_at: string;
}

/** The four switches in Me (messages.md, Notification settings in Me). All on for a new user. */
export interface NotificationSettings {
  learning: boolean;
  reward: boolean;
  activity: boolean;
  /** Shown on whatever the server returns, and never sent by an app. */
  security: boolean;
}
/** The switches a user can change. */
export type NotificationSwitch = 'learning' | 'reward' | 'activity';

export interface SystemMessagePage {
  items: SystemMessage[];
  /** Sent back as `before` for the next page; null on the last one. */
  next_before: number | null;
}

/** Feedback (messages.md, Feedback in full). The server's field for the kind is `category`. */
export type FeedbackCategory = 'bug' | 'suggestion' | 'question' | 'experience' | 'course_ai' | 'other';
export type FeedbackStatus = 'open' | 'in_progress' | 'replied' | 'closed';

export interface FaqItem {
  id: number;
  category: FeedbackCategory | (string & {});
  question: string;
  answer: string;
}

/** One feedback, as a row of My feedback. `closed_by` is not used by an app. */
export interface FeedbackTicket {
  id: number;
  category: FeedbackCategory | (string & {});
  /** A value this app does not know is shown raw, with the look of Waiting, and the conversation is read-only. */
  status: FeedbackStatus | (string & {});
  /** The first 80 characters of what the user wrote. */
  subject: string;
  /** Staff replied and the user has not opened it. */
  unread: boolean;
  created_at: string;
  last_message_at: string;
  closed_at: string | null;
}

export interface FeedbackAttachment {
  /** A file id: text, unlike the ids of messages and feedback. */
  id: string;
  mime_type: string | null;
  /** Null when the image is gone. Stops working 15 minutes after the conversation was loaded. */
  url: string | null;
}

/** `staff_name` is not used by an app. */
export interface FeedbackMessage {
  id: number;
  sender: 'user' | 'staff' | (string & {});
  text: string;
  attachments: FeedbackAttachment[];
  created_at: string;
}

/** A conversation: the row's fields and its messages, oldest first. */
export interface FeedbackThread extends FeedbackTicket {
  messages: FeedbackMessage[];
}

export interface FeedbackPage {
  items: FeedbackTicket[];
  next_before: number | null;
}
