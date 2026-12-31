import { useState, useRef, useEffect } from "react"
import { flushSync } from "react-dom"
import { useFieldArray } from "react-hook-form"

import {
  DndContext,
  closestCenter,
  KeyboardSensor,
  PointerSensor,
  useSensor,
  useSensors,
  DragStartEvent,
} from "@dnd-kit/core"

import {
  SortableContext,
  sortableKeyboardCoordinates,
  verticalListSortingStrategy,
} from "@dnd-kit/sortable"

import { CommandEditDialog } from "@/components/option/editor/CommandEditDialog"
import { CommandTypeSelectionDialog } from "@/components/option/editor/CommandTypeSelectionDialog"
import { FolderEditDialog } from "@/components/option/editor/FolderEditDialog"
import {
  CommandSchemaType,
  CommandsSchemaType,
  FoldersSchemaType,
} from "@/types/schema"

import {
  ANALYTICS_EVENTS,
  sendEvent,
  getCommandCreateEvent,
} from "@/services/analytics"
import {
  getCommandCreateParams,
  getCommandRemoveParams,
  recordOptionAction,
  sendCommandTypeAbandon,
  setOptionDialog,
} from "@/services/optionScreenAnalytics"
import { SCREEN, COMMAND_TYPE } from "@/const"
import type { Command, CommandFolder, SelectionCommand } from "@/types"

// Imported services and hooks
import {
  toCommandTree,
  toFlatten,
  type FlattenNode,
} from "@/services/option/commandTree"
import {
  isFolder,
  getDescendantFolderIds,
} from "@/services/option/commandUtils"
import { isValidDrop } from "@/services/option/dragAndDrop"
import {
  editCommandToHub,
  pushEditToHub,
  isHubShareable,
} from "@/services/hubShare"
import { showHubShareToast } from "@/components/option/HubShareToast"
import { CACHE_SECTIONS } from "@/services/settings/settingsCache"
import { enhancedSettings } from "@/services/settings/enhancedSettings"
import { Settings } from "@/services/settings/settings"
import { useCommandActions } from "@/hooks/option/useCommandActions"
import { useCommandDragDrop } from "@/hooks/option/useCommandDragDrop"
import { useSharedCommandIds } from "@/hooks/option/useSharedCommandIds"
import { CommandListMenu } from "./CommandListMenu"
import { CommandTreeRenderer } from "./CommandTreeRenderer"
import { generateId } from "@/lib/utils"
import { isSelectionCommand, commandTypeOf } from "@/lib/commandGuards"

// Drag filtering utilities

/**
 * Determines if a node is a descendant of any folder in the hidden folder set.
 * Used during drag operations to filter out items that should not be visible
 * when their parent folder is being dragged.
 *
 * @param node - The tree node to check
 * @param hiddenFolderIds - Set of folder IDs that are currently hidden (being dragged)
 * @returns true if the node belongs to any of the hidden folders
 */
const isDescendantOfHiddenFolder = (
  node: FlattenNode,
  hiddenFolderIds: Set<string>,
): boolean => {
  if (isSelectionCommand(node.content) || isFolder(node.content)) {
    return !!(
      node.content.parentFolderId &&
      hiddenFolderIds.has(node.content.parentFolderId)
    )
  }
  return false
}

function commandsFilter(
  nodes: FlattenNode[],
  draggingId?: string | null,
  folders: CommandFolder[] = [],
): FlattenNode[] {
  if (!draggingId) return nodes
  const draggingNode = nodes.find((n) => n.id === draggingId)
  if (isSelectionCommand(draggingNode?.content)) {
    return nodes
  }
  const descendantFolderIds = getDescendantFolderIds(draggingId, folders)
  const hiddenFolderIds = new Set([draggingId, ...descendantFolderIds])
  return nodes.filter(
    (node) => !isDescendantOfHiddenFolder(node, hiddenFolderIds),
  )
}

function isDroppable(
  selfNode: FlattenNode,
  activeNode?: FlattenNode,
  folders: CommandFolder[] = [],
): boolean {
  if (!activeNode) return true
  return isValidDrop(activeNode.content, selfNode.content, folders)
}

type CommandListProps = {
  control: any
  // Saves the form to storage right away, skipping the debounce
  saveNow?: () => Promise<void>
}

export const CommandList = ({ control, saveNow }: CommandListProps) => {
  const [draggingId, setDraggingId] = useState<string | null>(null)
  const [typeSelectionDialogOpen, setTypeSelectionDialogOpen] = useState(false)
  const [commandDialogOpen, _setCommandDialogOpen] = useState(false)
  const [folderDialogOpen, _setFolderDialogOpen] = useState(false)
  const [selectedType, setSelectedType] = useState<COMMAND_TYPE>()
  const [syncHubOnSave, setSyncHubOnSave] = useState(false)
  const addCommandButtonRef = useRef<HTMLButtonElement>(null)
  const addFolderButtonRef = useRef<HTMLButtonElement>(null)
  const commandsRef = useRef<HTMLUListElement>(null)
  const editDataRef = useRef<Command | CommandFolder | null>(null)
  const editParamHandledRef = useRef(false)

  const sharedCommandIds = useSharedCommandIds()

  const commandArray = useFieldArray<CommandsSchemaType, "commands", "_id">({
    name: "commands",
    control: control,
    keyName: "_id",
  })

  const folderArray = useFieldArray<FoldersSchemaType, "folders", "_id">({
    name: "folders",
    control: control,
    keyName: "_id",
  })

  const sensors = useSensors(
    useSensor(PointerSensor),
    useSensor(KeyboardSensor, {
      coordinateGetter: sortableKeyboardCoordinates,
    }),
  )

  const commandTree = toCommandTree(commandArray.fields, folderArray.fields)
  let flatten = toFlatten(commandTree)
  flatten = commandsFilter(flatten, draggingId, folderArray.fields)
  const activeNode = flatten.find((f) => f.id === draggingId)

  const setCommandDialogOpen = (open: boolean, type?: COMMAND_TYPE) => {
    if (!open) {
      editDataRef.current = null
      setSyncHubOnSave(false)
    } else {
      sendEvent(
        ANALYTICS_EVENTS.OPEN_DIALOG,
        {
          event_label: "command_edit",
          is_new: String(editDataRef.current == null),
          command_type: type ?? selectedType ?? COMMAND_TYPE.SEARCH,
        },
        SCREEN.OPTION,
      )
    }
    _setCommandDialogOpen(open)
  }

  // When the type selection was opened, to report it when closed with no
  // choice. Null while it is closed.
  const typeSelectionOpenedAtRef = useRef<number | null>(null)

  const setTypeSelectionOpen = (open: boolean, selected = false) => {
    if (open && typeSelectionOpenedAtRef.current == null) {
      typeSelectionOpenedAtRef.current = Date.now()
      setOptionDialog("command_type")
      sendEvent(
        ANALYTICS_EVENTS.OPEN_DIALOG,
        { event_label: "command_type" },
        SCREEN.OPTION,
      )
    } else if (!open && typeSelectionOpenedAtRef.current != null) {
      const openedAt = typeSelectionOpenedAtRef.current
      typeSelectionOpenedAtRef.current = null
      setOptionDialog("none")
      if (!selected) sendCommandTypeAbandon(openedAt)
    }
    setTypeSelectionDialogOpen(open)
  }

  const setFolderDialogOpen = (open: boolean) => {
    if (!open) {
      editDataRef.current = null
    }
    _setFolderDialogOpen(open)
  }

  const handleTypeSelect = (type: COMMAND_TYPE) => {
    setSelectedType(type)
    setTypeSelectionOpen(false, true)
    setCommandDialogOpen(true, type)
  }

  const handleTypeClick = () => {
    setSelectedType(undefined)
    setCommandDialogOpen(false)
    setTypeSelectionOpen(true)
  }

  const handleDragStart = (event: DragStartEvent) => {
    const { active } = event
    setDraggingId(active.id as string)
  }

  // Initialize command actions and drag drop functionality
  const commandActions = useCommandActions(
    commandArray,
    folderArray,
    commandTree,
  )

  const { handleDragEnd } = useCommandDragDrop(
    commandActions,
    commandArray.fields,
    folderArray.fields,
  )

  const handleDragEndWithReset = (event: any) => {
    setDraggingId(null)
    handleDragEnd(event)
  }

  const commandEditorOpen = (idx: number) => {
    const node = flatten[idx]
    editDataRef.current = node.content
    if (isSelectionCommand(node.content)) {
      const command = node.content as SelectionCommand
      const type = commandTypeOf(command)
      setSelectedType(type)
      setCommandDialogOpen(true, type)
    } else {
      setFolderDialogOpen(true)
    }
  }

  const commandUpsert = (data: SelectionCommand | CommandFolder) => {
    if (isSelectionCommand(data)) {
      const idx = commandArray.fields.findIndex((f) => f.id === data.id)
      if (idx >= 0) {
        commandArray.update(idx, data as CommandSchemaType)
        sendEvent(
          ANALYTICS_EVENTS.COMMAND_EDIT,
          {
            event_label: data.openMode,
          },
          SCREEN.OPTION,
        )
        recordOptionAction("command_edit")
      } else {
        commandArray.append(data as CommandSchemaType)
        sendEvent(
          getCommandCreateEvent(data.openMode),
          {
            event_label: data.openMode,
            ...getCommandCreateParams(data),
          },
          SCREEN.OPTION,
        )
        recordOptionAction("command_create")
        enhancedSettings
          .getSection(CACHE_SECTIONS.USER_STATS)
          .then((userStats) => {
            if (
              !userStats.hasShownHubShareToast &&
              isHubShareable(data as SelectionCommand)
            ) {
              showHubShareToast(data as SelectionCommand, () => {
                Settings.updateUserStats("hasShownHubShareToast", () => true)
              })
            }
          })
          .catch((err) => {
            console.error(
              "[CommandList] Failed to load user stats for hub share toast:",
              err,
            )
          })
      }
    } else {
      const idx = folderArray.fields.findIndex((f) => f.id === data.id)
      if (idx >= 0) {
        folderArray.update(idx, data)
      } else {
        folderArray.append(data)
        sendEvent(ANALYTICS_EVENTS.FOLDER_CREATE, {}, SCREEN.OPTION)
      }
    }
  }

  /**
   * Saves the command and then sends it to the Hub.
   *
   * When the Hub acknowledges, the service worker saves the fingerprint of the
   * sent content to storage. The command must be stored before that: if the
   * debounced form save ran later, it would overwrite the fingerprint with the
   * old one in the form, and the command would be marked as edited locally.
   */
  const upsertAndSendToHub = async (
    data: SelectionCommand,
    send: (command: SelectionCommand) => boolean,
  ) => {
    // Commit the update synchronously so that the form schedules its debounced
    // save now, which saveNow then takes over.
    flushSync(() => commandUpsert(data))
    await saveNow?.()
    send(data)
  }

  // location.search is fixed at page load (the service worker opens or navigates
  // the tab with these params via openOptionPage), so it is safe to read it
  // without adding it to the dependency array.
  useEffect(() => {
    if (editParamHandledRef.current) return
    const params = new URLSearchParams(location.search)
    const editCommandId = params.get("editCommand")
    const syncHub = params.get("syncHub")

    if (!editCommandId) {
      editParamHandledRef.current = true
      return
    }

    if (commandArray.fields.length === 0) return

    const command = commandArray.fields.find((f) => f.id === editCommandId)
    editParamHandledRef.current = true
    if (!command) {
      console.warn(
        `Command with id ${editCommandId} not found. Cannot open edit dialog.`,
      )
      return
    }

    const url = new URL(location.href)
    url.searchParams.delete("editCommand")
    url.searchParams.delete("syncHub")
    history.replaceState(null, "", url)

    editDataRef.current = command as SelectionCommand
    const type = commandTypeOf(command as SelectionCommand)
    setSelectedType(type)
    setSyncHubOnSave(syncHub === "1")
    setCommandDialogOpen(true, type)
  }, [commandArray.fields])

  const commandCopy = (idx: number, title: string) => {
    const node = flatten[idx]
    if (isFolder(node.content)) {
      return
    }
    const index = commandArray.fields.findIndex((f) => f.id === node.id)
    if (index < 0) return
    const cmd = commandArray.fields[index]
    cmd.id = generateId()
    cmd.title = title
    commandArray.insert(index + 1, cmd)
  }

  const handleUpdateCommandId = (commandId: string, newId: string) => {
    Settings.updateCommandId(commandId, newId).catch((err) => {
      console.error("[handleUpdateCommandId] Failed to update command ID:", err)
    })
  }

  const commandRemove = (idx: number) => {
    const node = flatten[idx]
    if (isSelectionCommand(node.content)) {
      commandArray.remove(
        commandArray.fields.findIndex((f) => f.id === node.id),
      )
      sendEvent(
        ANALYTICS_EVENTS.COMMAND_REMOVE,
        {
          event_label: node.content.openMode,
          ...getCommandRemoveParams(node.content),
        },
        SCREEN.OPTION,
      )
      recordOptionAction("command_remove")
    } else {
      commandActions.commandRemove(node.id)
    }
  }

  useEffect(() => {
    commandsRef.current?.style.setProperty(
      "height",
      commandsRef.current.scrollHeight + "px",
    )
  }, [commandArray.fields, folderArray.fields])

  return (
    <>
      <CommandListMenu
        onAddCommand={() => setTypeSelectionOpen(true)}
        onAddFolder={() => setFolderDialogOpen(true)}
        addCommandButtonRef={addCommandButtonRef}
        addFolderButtonRef={addFolderButtonRef}
        commandCount={commandArray.fields.length}
      />
      <CommandTypeSelectionDialog
        open={typeSelectionDialogOpen}
        onOpenChange={(open) => setTypeSelectionOpen(open)}
        onSelect={handleTypeSelect}
      />
      <CommandEditDialog
        mode={
          syncHubOnSave
            ? "hubEdit"
            : editDataRef.current != null
              ? "edit"
              : "new"
        }
        open={commandDialogOpen}
        onOpenChange={setCommandDialogOpen}
        onSubmit={(command) => {
          if (syncHubOnSave) {
            setSyncHubOnSave(false)
            void upsertAndSendToHub(command, editCommandToHub)
          } else {
            commandUpsert(command)
          }
        }}
        onSubmitAndShare={(command) => {
          void upsertAndSendToHub(command, pushEditToHub)
        }}
        folders={folderArray.fields}
        initialCommand={editDataRef.current as SelectionCommand}
        selectedType={selectedType ?? COMMAND_TYPE.SEARCH}
        onTypeClick={handleTypeClick}
        isShared={
          editDataRef.current != null &&
          isSelectionCommand(editDataRef.current) &&
          sharedCommandIds.has(editDataRef.current.id)
        }
      />
      <FolderEditDialog
        open={folderDialogOpen}
        onOpenChange={setFolderDialogOpen}
        onSubmit={(folder) => commandUpsert(folder)}
        folder={editDataRef.current as CommandFolder}
        folders={folderArray.fields}
      />
      <ul ref={commandsRef}>
        <DndContext
          sensors={sensors}
          collisionDetection={closestCenter}
          onDragStart={handleDragStart}
          onDragEnd={handleDragEndWithReset}
        >
          <SortableContext
            items={flatten}
            strategy={verticalListSortingStrategy}
          >
            <CommandTreeRenderer
              nodes={flatten}
              folders={folderArray.fields}
              activeNode={activeNode}
              onEdit={commandEditorOpen}
              onRemove={commandRemove}
              onCopy={commandCopy}
              isDroppable={(node, activeNode) =>
                isDroppable(node, activeNode, folderArray.fields)
              }
              onUpdateCommandId={handleUpdateCommandId}
              sharedCommandIds={sharedCommandIds}
            />
          </SortableContext>
        </DndContext>
      </ul>
    </>
  )
}
