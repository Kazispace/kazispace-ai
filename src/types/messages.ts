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
