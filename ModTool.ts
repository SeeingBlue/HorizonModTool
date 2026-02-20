import * as hz from 'horizon/core';
import { NoesisGizmo } from 'horizon/noesis';

// ============================================================================
// INTERFACES
// ============================================================================

interface PlayerInfo {
  index: number;
  name: string;
  id: number;
  isSelected: string;
  events: {
    selectPlayerEvent: () => void;
  };
  [key: string]: number | string | (() => void) | { selectPlayerEvent: () => void };
}

interface StatusLoadRequestPayload {
  targetPlayerId: number;
  requestingPlayerId: number;
  [key: string]: number;
}

interface StatusLoadResponsePayload {
  targetPlayerId: number;
  status: number;
  [key: string]: number;
}

interface StatusSaveRequestPayload {
  targetPlayerId: number;
  status: number;
  requestingPlayerId: number;
  [key: string]: number;
}

interface StatusSaveResponsePayload {
  targetPlayerId: number;
  status: number;
  [key: string]: number;
}

interface UiAccessRequestPayload {
  requestingPlayerId: number;
  [key: string]: number;
}

interface UiAccessResponsePayload {
  requestingPlayerId: number;
  status: number;
  canViewUi: boolean;
  [key: string]: number | boolean;
}

// ============================================================================
// PLAYER LIST COMPONENT
// ============================================================================

class ModTool extends hz.Component<typeof ModTool> {
  static propsDefinition = {
    spawnPoint1: {
      type: hz.PropTypes.Entity
    },
    spawnPoint2: {
      type: hz.PropTypes.Entity
    },
    spawnPoint3: {
      type: hz.PropTypes.Entity
    }
  };

  private players: PlayerInfo[] = [];
  private playerObjects: Map<number, hz.Player> = new Map();
  private selectedPlayerId: number | null = null;
  private selectedPlayerStatus: number | null = null;
  private canViewUi: boolean = false;
  private currentTab: string = "voice";
  private readonly statusStorageKey = "ModTool:status";
  private readonly loadStatusRequestEvent = new hz.NetworkEvent<StatusLoadRequestPayload>("ModTool_LoadStatusRequest");
  private readonly loadStatusResponseEvent = new hz.NetworkEvent<StatusLoadResponsePayload>("ModTool_LoadStatusResponse");
  private readonly saveStatusRequestEvent = new hz.NetworkEvent<StatusSaveRequestPayload>("ModTool_SaveStatusRequest");
  private readonly saveStatusResponseEvent = new hz.NetworkEvent<StatusSaveResponsePayload>("ModTool_SaveStatusResponse");
  private readonly uiAccessRequestEvent = new hz.NetworkEvent<UiAccessRequestPayload>("ModTool_UiAccessRequest");
  private readonly uiAccessResponseEvent = new hz.NetworkEvent<UiAccessResponsePayload>("ModTool_UiAccessResponse");

  private readonly voiceEventHandlers = {
    setMuteEvent: () => this.setVoiceMode(hz.VoipSettingValues.Mute),
    setWhisperEvent: () => this.setVoiceMode(hz.VoipSettingValues.Whisper),
    setNearbyEvent: () => this.setVoiceMode(hz.VoipSettingValues.Nearby),
    setDefaultEvent: () => this.setVoiceMode(hz.VoipSettingValues.Default),
    setExtendedEvent: () => this.setVoiceMode(hz.VoipSettingValues.Extended),
    setGlobalEvent: () => this.setVoiceMode(hz.VoipSettingValues.Global)
  };

  private readonly teleportEventHandlers = {
    teleportSpawn1Event: () => this.teleportToSpawn(1),
    teleportSpawn2Event: () => this.teleportToSpawn(2),
    teleportSpawn3Event: () => this.teleportToSpawn(3),
    teleportRandomEvent: () => this.teleportToRandom()
  };

  private readonly scaleEventHandlers = {
    increaseScaleEvent: () => this.adjustScale(0.1),
    decreaseScaleEvent: () => this.adjustScale(-0.1),
    resetScaleEvent: () => this.resetScale()
  };

  private readonly locomotionEventHandlers = {
    increaseLocomotionSpeedEvent: () => this.adjustLocomotionSpeed(0.5),
    decreaseLocomotionSpeedEvent: () => this.adjustLocomotionSpeed(-0.5),
    zeroLocomotionSpeedEvent: () => this.setLocomotionSpeed(0),
    resetLocomotionSpeedEvent: () => this.resetLocomotionSpeed(),
    increaseGravityEvent: () => this.adjustGravity(1.0),
    decreaseGravityEvent: () => this.adjustGravity(-1.0),
    zeroGravityEvent: () => this.setGravity(0),
    resetGravityEvent: () => this.resetGravity(),
    increaseJumpSpeedEvent: () => this.adjustJumpSpeed(0.5),
    decreaseJumpSpeedEvent: () => this.adjustJumpSpeed(-0.5),
    resetJumpSpeedEvent: () => this.resetJumpSpeed()
  };

  private readonly statusEventHandlers = {
    setStatusNormalEvent: () => this.setSelectedPlayerStatus(0),
    setStatusBannedEvent: () => this.setSelectedPlayerStatus(-1),
    setStatusVipEvent: () => this.setSelectedPlayerStatus(1),
    setStatusModEvent: () => this.setSelectedPlayerStatus(2),
    setStatusAdminEvent: () => this.setSelectedPlayerStatus(3)
  };

  private readonly tabEventHandlers = {
    selectVoiceTabEvent: () => this.selectTab("voice"),
    selectTeleportTabEvent: () => this.selectTab("teleport"),
    selectScaleTabEvent: () => this.selectTab("scale"),
    selectLocomotionTabEvent: () => this.selectTab("locomotion")
  };

  // ========================================================================
  // LIFECYCLE
  // ========================================================================

  start() {
    this.connectStatusNetworkEvents();

    if (!this.isServerContext()) {
      this.setLocalUiVisibility(false);
      this.requestUiAccessForLocalPlayer();
    }

    // Listen for players entering the world
    this.connectCodeBlockEvent(
      this.entity,
      hz.CodeBlockEvents.OnPlayerEnterWorld,
      (player: hz.Player) => this.onPlayerEntered(player)
    );

    // Initialize with any players already in the world
/*     this.async.setTimeout(() => {
      this.initializeExistingPlayers();
    }, 100); */
  }

  private connectStatusNetworkEvents(): void {
    if (this.isServerContext()) {
      this.connectNetworkBroadcastEvent(
        this.loadStatusRequestEvent,
        (payload: StatusLoadRequestPayload) => this.handleLoadStatusRequest(payload)
      );

      this.connectNetworkBroadcastEvent(
        this.saveStatusRequestEvent,
        (payload: StatusSaveRequestPayload) => this.handleSaveStatusRequest(payload)
      );

      this.connectNetworkBroadcastEvent(
        this.uiAccessRequestEvent,
        (payload: UiAccessRequestPayload) => this.handleUiAccessRequest(payload)
      );
    }

    this.connectNetworkEvent(
      this.world.getLocalPlayer(),
      this.loadStatusResponseEvent,
      (payload: StatusLoadResponsePayload) => this.handleLoadStatusResponse(payload)
    );

    this.connectNetworkEvent(
      this.world.getLocalPlayer(),
      this.saveStatusResponseEvent,
      (payload: StatusSaveResponsePayload) => this.handleSaveStatusResponse(payload)
    );

    this.connectNetworkEvent(
      this.world.getLocalPlayer(),
      this.uiAccessResponseEvent,
      (payload: UiAccessResponsePayload) => this.handleUiAccessResponse(payload)
    );
  }

  private isServerContext(): boolean {
    return this.world.getLocalPlayer().id === this.world.getServerPlayer().id;
  }

  private getTrackedPlayerById(playerId: number): hz.Player | null {
    const trackedPlayer = this.playerObjects.get(playerId);
    if (trackedPlayer) {
      return trackedPlayer;
    }

    const worldPlayer = this.world.getPlayers().find(player => player.id === playerId);
    if (worldPlayer) {
      this.playerObjects.set(playerId, worldPlayer);
      return worldPlayer;
    }

    return null;
  }

  private readPlayerStatus(player: hz.Player): number {
    const storedStatus = this.world.persistentStorage.getPlayerVariable<number>(
      player,
      this.statusStorageKey
    );

    if (storedStatus === null || storedStatus === undefined) {
      return 0;
    }

    return storedStatus;
  }

  private canPlayerAccessUi(player: hz.Player): boolean {
    return this.readPlayerStatus(player) >= 2;
  }

  private setLocalUiVisibility(visible: boolean): void {
    const noesisGizmo = this.entity.as(NoesisGizmo);
    if (noesisGizmo) {
      noesisGizmo.setLocalEntityVisibility(visible);
    }
  }

  private requestUiAccessForLocalPlayer(): void {
    this.sendNetworkBroadcastEvent(this.uiAccessRequestEvent, {
      requestingPlayerId: this.world.getLocalPlayer().id
    });
  }

  private sendUiAccessResponseToPlayer(player: hz.Player): void {
    const status = this.readPlayerStatus(player);
    const canViewUi = status >= 2;

    this.sendNetworkEvent(player, this.uiAccessResponseEvent, {
      requestingPlayerId: player.id,
      status: status,
      canViewUi: canViewUi
    });
  }

  private handleUiAccessRequest(payload: UiAccessRequestPayload): void {
    if (!this.isServerContext()) {
      return;
    }

    const requestingPlayer = this.getTrackedPlayerById(payload.requestingPlayerId);
    if (!requestingPlayer) {
      return;
    }

    this.sendUiAccessResponseToPlayer(requestingPlayer);
  }

  private handleLoadStatusRequest(payload: StatusLoadRequestPayload): void {
    if (!this.isServerContext()) {
      return;
    }

    const targetPlayer = this.getTrackedPlayerById(payload.targetPlayerId);
    const requestingPlayer = this.getTrackedPlayerById(payload.requestingPlayerId);
    if (!targetPlayer || !requestingPlayer) {
      return;
    }

    if (!this.canPlayerAccessUi(requestingPlayer)) {
      return;
    }

    const status = this.readPlayerStatus(targetPlayer);
    this.sendNetworkEvent(requestingPlayer, this.loadStatusResponseEvent, {
      targetPlayerId: payload.targetPlayerId,
      status: status
    });
  }

  private handleSaveStatusRequest(payload: StatusSaveRequestPayload): void {
    if (!this.isServerContext()) {
      return;
    }

    const targetPlayer = this.getTrackedPlayerById(payload.targetPlayerId);
    const requestingPlayer = this.getTrackedPlayerById(payload.requestingPlayerId);
    if (!targetPlayer || !requestingPlayer) {
      return;
    }

    if (!this.canPlayerAccessUi(requestingPlayer)) {
      return;
    }

    this.world.persistentStorage.setPlayerVariable(targetPlayer, this.statusStorageKey, payload.status);

    this.sendNetworkEvent(requestingPlayer, this.saveStatusResponseEvent, {
      targetPlayerId: payload.targetPlayerId,
      status: payload.status
    });
  }

  private handleLoadStatusResponse(payload: StatusLoadResponsePayload): void {
    if (this.selectedPlayerId !== payload.targetPlayerId) {
      return;
    }

    this.selectedPlayerStatus = payload.status;
    this.updateUI();
  }

  private handleSaveStatusResponse(payload: StatusSaveResponsePayload): void {
    if (this.selectedPlayerId !== payload.targetPlayerId) {
      return;
    }

    this.selectedPlayerStatus = payload.status;
    this.updateUI();
  }

  private handleUiAccessResponse(payload: UiAccessResponsePayload): void {
    if (payload.requestingPlayerId !== this.world.getLocalPlayer().id) {
      return;
    }

    this.canViewUi = payload.canViewUi;
    this.setLocalUiVisibility(this.canViewUi);

    if (!this.canViewUi) {
      this.selectedPlayerId = null;
      this.selectedPlayerStatus = null;
      return;
    }

    this.updateUI();
  }

  // ========================================================================
  // EVENT HANDLERS
  // ========================================================================

  private onPlayerEntered(player: hz.Player): void {
    const playerId = player.id;

    // Store player object reference
    this.playerObjects.set(playerId, player);
    const playerInfo: PlayerInfo = {
      index: player.index.get(),
      name: player.name.get(),
      id: playerId,
      isSelected: "False",
      events: {
        selectPlayerEvent: () => this.selectPlayer(playerId)
      }
    };

    // Add player if not already in list
    if (!this.players.some(p => p.id === playerId)) {
      this.players.push(playerInfo);

      if (this.isServerContext()) {
        this.sendUiAccessResponseToPlayer(player);
      }
      
      // Sort by index for consistent display
      this.players.sort((a, b) => a.index - b.index);
      
      this.updateUI();
    }
  }

  private initializeExistingPlayers(): void {
    const existingPlayers = this.world.getPlayers();

    existingPlayers.forEach(player => {
      const playerId = player.id;
      
      // Store player object reference
      this.playerObjects.set(playerId, player);
      
      const playerInfo: PlayerInfo = {
        index: player.index.get(),
        name: player.name.get(),
        id: playerId,
        isSelected: "False",
        events: {
          selectPlayerEvent: () => this.selectPlayer(playerId)
        }
      };
      
      if (!this.players.some(p => p.id === playerId)) {
        this.players.push(playerInfo);
      }
    });

    // Sort by index for consistent display
    this.players.sort((a, b) => a.index - b.index);
    
    this.updateUI();
  }

  private selectPlayer(playerId: number): void {
    // Deselect all players
    this.players.forEach(p => {
      p.isSelected = "False";
    });
    
    // Select the clicked player
    const selectedPlayer = this.players.find(p => p.id === playerId);
    if (selectedPlayer) {
      selectedPlayer.isSelected = "True";
      this.selectedPlayerId = playerId;
      this.selectedPlayerStatus = null;
      this.requestSelectedPlayerStatus(playerId);
    }
    
    this.updateUI();
  }

  private setVoiceMode(mode: hz.VoipSetting): void {
    if (this.selectedPlayerId === null) {
      return;
    }
    
    const player = this.playerObjects.get(this.selectedPlayerId);
    if (player) {
      console.log(`Setting VOIP mode for player ${player.name.get()} to ${mode}`);
      player.setVoipSetting(mode);
    }
  }

  private teleportToSpawn(spawnIndex: number): void {
    if (this.selectedPlayerId === null) {
      console.log("No player selected for teleport");
      return;
    }

    const player = this.playerObjects.get(this.selectedPlayerId);
    if (!player) {
      console.log("Player not found");
      return;
    }

    let spawnPoint: hz.Entity | null | undefined = null;
    if (spawnIndex === 1) {
      spawnPoint = this.props.spawnPoint1;
    } else if (spawnIndex === 2) {
      spawnPoint = this.props.spawnPoint2;
    } else if (spawnIndex === 3) {
      spawnPoint = this.props.spawnPoint3;
    }

    if (spawnPoint) {
      const spawnGizmo = spawnPoint.as(hz.SpawnPointGizmo);
      if (spawnGizmo) {
        console.log(`Teleporting ${player.name.get()} to spawn point ${spawnIndex}`);
        spawnGizmo.teleportPlayer(player);
      } else {
        console.log(`Spawn point ${spawnIndex} is not a SpawnPointGizmo`);
      }
    } else {
      console.log(`Spawn point ${spawnIndex} not configured`);
    }
  }

  private teleportToRandom(): void {
    if (this.selectedPlayerId === null) {
      console.log("No player selected for random teleport");
      return;
    }

    const player = this.playerObjects.get(this.selectedPlayerId);
    if (!player) {
      console.log("Player not found");
      return;
    }

    const currentPos = player.position.get();
    
    // Generate random offset within 50 meters
    const randomX = (Math.random() - 0.5) * 100; // -50 to +50
    const randomZ = (Math.random() - 0.5) * 100; // -50 to +50
    
    const newPos = new hz.Vec3(
      currentPos.x + randomX,
      currentPos.y,
      currentPos.z + randomZ
    );

    console.log(`Teleporting ${player.name.get()} to random position: ${newPos.toString()}`);
    player.position.set(newPos);
  }

  private selectTab(tabName: string): void {
    this.currentTab = tabName;
    this.updateUI();
  }

  private adjustScale(delta: number): void {
    if (this.selectedPlayerId === null) {
      console.log("No player selected for scale adjustment");
      return;
    }

    const player = this.playerObjects.get(this.selectedPlayerId);
    if (!player) {
      console.log("Player not found");
      return;
    }

    const currentScale = player.avatarScale.get();
    const newScale = Math.max(0.05, Math.min(50, currentScale + delta));
    
    console.log(`Adjusting ${player.name.get()} scale from ${currentScale.toFixed(2)} to ${newScale.toFixed(2)}`);
    player.avatarScale.set(newScale);
  }

  private resetScale(): void {
    if (this.selectedPlayerId === null) {
      console.log("No player selected for scale reset");
      return;
    }

    const player = this.playerObjects.get(this.selectedPlayerId);
    if (!player) {
      console.log("Player not found");
      return;
    }

    console.log(`Resetting ${player.name.get()} scale to 1.0`);
    player.avatarScale.set(1.0);
  }

  private adjustLocomotionSpeed(delta: number): void {
    if (this.selectedPlayerId === null) {
      console.log("No player selected for locomotion speed adjustment");
      return;
    }

    const player = this.playerObjects.get(this.selectedPlayerId);
    if (!player) {
      console.log("Player not found");
      return;
    }

    const currentSpeed = player.locomotionSpeed.get();
    const newSpeed = Math.max(0, Math.min(45, currentSpeed + delta));

    console.log(`Adjusting ${player.name.get()} locomotion speed from ${currentSpeed.toFixed(2)} to ${newSpeed.toFixed(2)}`);
    player.locomotionSpeed.set(newSpeed);
  }

  private setLocomotionSpeed(speed: number): void {
    if (this.selectedPlayerId === null) {
      console.log("No player selected for locomotion speed update");
      return;
    }

    const player = this.playerObjects.get(this.selectedPlayerId);
    if (!player) {
      console.log("Player not found");
      return;
    }

    const clampedSpeed = Math.max(0, Math.min(45, speed));
    console.log(`Setting ${player.name.get()} locomotion speed to ${clampedSpeed.toFixed(2)}`);
    player.locomotionSpeed.set(clampedSpeed);
  }

  private resetLocomotionSpeed(): void {
    if (this.selectedPlayerId === null) {
      console.log("No player selected for locomotion speed reset");
      return;
    }

    const player = this.playerObjects.get(this.selectedPlayerId);
    if (!player) {
      console.log("Player not found");
      return;
    }

    const defaultSpeed = 4.5;
    console.log(`Resetting ${player.name.get()} locomotion speed to ${defaultSpeed.toFixed(2)}`);
    player.locomotionSpeed.set(defaultSpeed);
  }

  private adjustGravity(delta: number): void {
    if (this.selectedPlayerId === null) {
      console.log("No player selected for gravity adjustment");
      return;
    }

    const player = this.playerObjects.get(this.selectedPlayerId);
    if (!player) {
      console.log("Player not found");
      return;
    }

    const currentGravity = player.gravity.get();
    console.log(`Current gravity for ${player.name.get()}: ${currentGravity.toFixed(2)}`);
    const newGravity = Math.max(-100, Math.min(100, currentGravity + delta));

    console.log(`Adjusting ${player.name.get()} gravity from ${currentGravity.toFixed(2)} to ${newGravity.toFixed(2)}`);
    player.gravity.set(newGravity);
  }

  private setGravity(gravity: number): void {
    if (this.selectedPlayerId === null) {
      console.log("No player selected for gravity update");
      return;
    }

    const player = this.playerObjects.get(this.selectedPlayerId);
    if (!player) {
      console.log("Player not found");
      return;
    }

    const clampedGravity = Math.max(-100, Math.min(100, gravity));
    console.log(`Setting ${player.name.get()} gravity to ${clampedGravity.toFixed(2)}`);
    player.gravity.set(clampedGravity);
  }

  private resetGravity(): void {
    if (this.selectedPlayerId === null) {
      console.log("No player selected for gravity reset");
      return;
    }

    const player = this.playerObjects.get(this.selectedPlayerId);
    if (!player) {
      console.log("Player not found");
      return;
    }

    const defaultGravity = 9.8;
    console.log(`Resetting ${player.name.get()} gravity to ${defaultGravity.toFixed(2)}`);
    player.gravity.set(defaultGravity);
  }

  private adjustJumpSpeed(delta: number): void {
    if (this.selectedPlayerId === null) {
      console.log("No player selected for jump speed adjustment");
      return;
    }

    const player = this.playerObjects.get(this.selectedPlayerId);
    if (!player) {
      console.log("Player not found");
      return;
    }

    const currentJumpSpeed = player.jumpSpeed.get();
    const newJumpSpeed = Math.max(0, Math.min(45, currentJumpSpeed + delta));

    console.log(`Adjusting ${player.name.get()} jump speed from ${currentJumpSpeed.toFixed(2)} to ${newJumpSpeed.toFixed(2)}`);
    player.jumpSpeed.set(newJumpSpeed);
  }

  private resetJumpSpeed(): void {
    if (this.selectedPlayerId === null) {
      console.log("No player selected for jump speed reset");
      return;
    }

    const player = this.playerObjects.get(this.selectedPlayerId);
    if (!player) {
      console.log("Player not found");
      return;
    }

    const defaultJumpSpeed = 4.3;
    console.log(`Resetting ${player.name.get()} jump speed to ${defaultJumpSpeed.toFixed(2)}`);
    player.jumpSpeed.set(defaultJumpSpeed);
  }

  private requestSelectedPlayerStatus(playerId: number): void {
    if (!this.canViewUi) {
      return;
    }

    this.sendNetworkBroadcastEvent(this.loadStatusRequestEvent, {
      targetPlayerId: playerId,
      requestingPlayerId: this.world.getLocalPlayer().id
    });
  }

  private setSelectedPlayerStatus(status: number): void {
    if (this.selectedPlayerId === null) {
      console.log("No player selected for status change");
      return;
    }

    if (!this.canViewUi) {
      return;
    }

    this.sendNetworkBroadcastEvent(this.saveStatusRequestEvent, {
      targetPlayerId: this.selectedPlayerId,
      status: status,
      requestingPlayerId: this.world.getLocalPlayer().id
    });
  }

  private getSelectedPlayerStatusLabel(): string {
    if (this.selectedPlayerStatus === null) {
      return "No Selection";
    }

    switch (this.selectedPlayerStatus) {
      case -1:
        return "Banned";
      case 1:
        return "VIP";
      case 2:
        return "Mod";
      case 3:
        return "Admin";
      case 0:
        return "Normal";
      default:
        return "Unknown";
    }
  }

  // ========================================================================
  // UI UPDATE
  // ========================================================================

  private updateUI(): void {
    const dataContext = {
      players: this.players,
      playerCount: this.players.length,
      selectedPlayerStatusLabel: this.getSelectedPlayerStatusLabel(),
      selectedPlayerStatusCode: this.selectedPlayerStatus !== null ? `${this.selectedPlayerStatus}` : "--",
      isVoiceTabSelected: this.currentTab === "voice" ? "True" : "False",
      isTeleportTabSelected: this.currentTab === "teleport" ? "True" : "False",
      isScaleTabSelected: this.currentTab === "scale" ? "True" : "False",
      isLocomotionTabSelected: this.currentTab === "locomotion" ? "True" : "False",
      events: {
        ...this.voiceEventHandlers,
        ...this.teleportEventHandlers,
        ...this.scaleEventHandlers,
        ...this.locomotionEventHandlers,
        ...this.statusEventHandlers,
        ...this.tabEventHandlers
      }
    };

    const noesisGizmo = this.entity.as(NoesisGizmo);
    if (noesisGizmo) {
      noesisGizmo.dataContext = dataContext;
    }
  }
}

hz.Component.register(ModTool);