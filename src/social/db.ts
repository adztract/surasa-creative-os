import {
  collection, doc, onSnapshot, runTransaction, serverTimestamp,
} from "firebase/firestore";
import { db } from "../firebase";
import type { WorkspaceId } from "../types";
import { isMonthlyBrief, isSocialPost, type MonthlyBrief, type MonthlyBriefInput, type SocialPost, type SocialPostInput } from "./content";

export function subscribeToSocialPosts(workspaceId: WorkspaceId, receive: (posts: SocialPost[]) => void, fail: (error: Error) => void) {
  return onSnapshot(collection(db, "workspaces", workspaceId, "socialPosts"), (snapshot) => {
    receive(snapshot.docs.map((row) => ({ ...row.data(), id: row.id }) as SocialPost));
  }, fail);
}

export function subscribeToMonthlyBrief(workspaceId: WorkspaceId, month: string, receive: (brief: MonthlyBrief | null) => void, fail: (error: Error) => void) {
  return onSnapshot(doc(db, "workspaces", workspaceId, "socialBriefs", month), (snapshot) => {
    receive(snapshot.exists() ? snapshot.data() as MonthlyBrief : null);
  }, fail);
}

export async function saveMonthlyBrief(workspaceId: WorkspaceId, month: string, input: MonthlyBriefInput, version: number) {
  if (!isMonthlyBrief(input)) throw new Error("Enter a brand and monthly objectives.");
  const ref = doc(db, "workspaces", workspaceId, "socialBriefs", month);
  await runTransaction(db, async (transaction) => {
    const snapshot = await transaction.get(ref);
    if ((snapshot.data()?.version ?? 0) !== version) throw new Error("Someone changed this item. Close the editor and reopen the latest version.");
    transaction.set(ref, { ...input, version: version + 1, updatedAt: serverTimestamp() });
  });
}

export async function updateSocialPost(workspaceId: WorkspaceId, id: string, input: SocialPostInput, version: number) {
  if (!isSocialPost(input)) throw new Error("Check the title, brand and dates. Artwork must be due on or before publication.");
  const ref = doc(db, "workspaces", workspaceId, "socialPosts", id);
  await runTransaction(db, async (transaction) => {
    const snapshot = await transaction.get(ref);
    if (snapshot.data()?.version !== version) throw new Error("Someone changed this item. Close the editor and reopen the latest version.");
    transaction.set(ref, { ...input, version: version + 1, updatedAt: serverTimestamp() });
  });
}

export async function addSocialPosts(workspaceId: WorkspaceId, posts: { id: string; input: SocialPostInput }[]) {
  if (!posts.length || posts.length > 24 || posts.some(({ input }) => !isSocialPost(input))) {
    throw new Error("Check the selected posts and their artwork and publish dates.");
  }
  const refs = posts.map(({ id }) => doc(db, "workspaces", workspaceId, "socialPosts", id));
  await runTransaction(db, async (transaction) => {
    const snapshots = await Promise.all(refs.map((ref) => transaction.get(ref)));
    posts.forEach(({ input }, index) => {
      if (!snapshots[index].exists()) {
        transaction.set(refs[index], { ...input, version: 1, updatedAt: serverTimestamp() });
      }
    });
  });
}
