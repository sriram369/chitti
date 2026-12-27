import { ChittiRoomId } from "@t3tools/contracts/baseSchemas";
import { createFileRoute } from "@tanstack/react-router";

import { RoomPage } from "../components/rooms/RoomPage";

export const Route = createFileRoute("/_chat/rooms/$roomId")({
  component: RoomRoute,
});

function RoomRoute() {
  const roomId = Route.useParams({ select: (params) => ChittiRoomId.make(params.roomId) });
  return <RoomPage key={roomId} roomId={roomId} />;
}
