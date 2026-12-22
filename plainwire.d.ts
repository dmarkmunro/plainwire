export type Act = 'ask' | 'tell' | 'done' | 'fail' | 'hold' | 'pass' | 'ok' | 'stop';
export interface Ref { $ref: string }
export type Value = string | number | boolean | null | Ref | Value[] | { [key: string]: Value };
export type Body = { [key: string]: Value };
export interface Message { act: Act; id: string; to?: string[]; re?: string; from?: string; body: Body }
export type MessageInput = Omit<Message, 'body'> & { body?: Body };
export interface Problem { id: string; path: string; message: string }
export interface ReadError { line: number; message: string; hint: string }
export interface ReadResult {
  /** True when at least one message was read and there were no errors. */
  ok: boolean;
  messages: Message[];
  errors: ReadError[];
  notes: { line: number; message: string }[];
  ignored: { line: number; text: string }[];
  /** Text to send back to the agent. Empty when ok is true. */
  retry: string;
}
export const ACTS: Act[];
export const WIRE_VERSION: '0.2';
export const LIMITS: Readonly<{ messageBytes: number; threadBytes: number; depth: number }>;
/** Write one message or a whole thread. Throws on data that cannot be kept exactly. */
export function encode(message: MessageInput | MessageInput[]): string;
/** Strict reader. Throws with a line number on the first fault. */
export function decode(text: string): Message[];
/** Reader for raw model replies. Reports faults and keeps the sound messages. */
export function read(text: string, known?: Pick<Message, 'id'>[]): ReadResult;
export function resolve(ref: Ref, messages: MessageInput[]): Value;
/** Copy a message with every reference replaced by its value. */
export function expand(message: MessageInput, messages: MessageInput[]): Message;
/** Find broken replies and references in a thread. */
export function check(messages: MessageInput[]): Problem[];
export function parseMessages(text: string): MessageInput | MessageInput[];
export function compact(input: MessageInput | MessageInput[]): Message[];
export function prepare(messages: MessageInput[]): Readonly<{
  resolve(ref: Ref): Value;
  expand(message: MessageInput): Message;
}>;
