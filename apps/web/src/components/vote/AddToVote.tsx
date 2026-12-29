/**
 * CONTRACT (owned by the vote worker): "Add to group vote" toggle. Keeps a shortlist (max 5) in
 * localStorage key "kc.shortlist" and shows a link to /vote/new when ≥2 are selected.
 */
export interface AddToVoteProps {
  lang: "en" | "hi" | "ta";
  destinationId: string;
  name: string;
}
export default function AddToVote(props: AddToVoteProps) {
  return <button class="rounded-full border px-3 py-1 text-sm" type="button">+ Vote: {props.name}</button>;
}
