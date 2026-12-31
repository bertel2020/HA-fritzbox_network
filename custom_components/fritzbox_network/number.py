"""How long a ring buffer holds and how much."""

from __future__ import annotations

from homeassistant.components.number import NumberDeviceClass, NumberEntity, NumberMode
from homeassistant.const import EntityCategory, UnitOfInformation, UnitOfTime
from homeassistant.core import HomeAssistant, callback
from homeassistant.helpers.device_registry import DeviceInfo
from homeassistant.helpers.entity_platform import AddConfigEntryEntitiesCallback
from homeassistant.helpers.update_coordinator import CoordinatorEntity

from .capture import RING_MAX_MB, RING_MAX_MINUTES, RING_MIN_MINUTES
from .const import DOMAIN, KEY_LED_BRIGHTNESS, KEY_RING_MINUTES, KEY_RING_SIZE
from .coordinator import FritzNetworkConfigEntry, FritzNetworkCoordinator
from .entity import FritzNetworkRingEntity, async_ring_sources, ring_refusal
from .repeater import RepeaterCoordinator

PARALLEL_UPDATES = 0


async def async_setup_entry(
    hass: HomeAssistant,
    entry: FritzNetworkConfigEntry,
    async_add_entities: AddConfigEntryEntitiesCallback,
) -> None:
    _async_setup_led(entry, async_add_entities)
    for key, entity in (
        (KEY_RING_MINUTES, FritzNetworkRingMinutes),
        (KEY_RING_SIZE, FritzNetworkRingSize),
    ):
        async_add_entities(
            entity(hass, entry, source) for source in async_ring_sources(hass, entry, "number", key)
        )


@callback
def _async_setup_led(
    entry: FritzNetworkConfigEntry, async_add_entities: AddConfigEntryEntitiesCallback
) -> None:
    """The brightness of the LEDs, once the box has told that it can dim them."""
    coordinator = entry.runtime_data
    if not coordinator.can_write:
        return
    added = False

    @callback
    def _add() -> None:
        nonlocal added
        if not added and coordinator.led is not None and coordinator.led["can_dim"]:
            added = True
            async_add_entities([FritzNetworkLedBrightness(coordinator)])

    _add()
    entry.async_on_unload(coordinator.async_add_listener(_add))


class FritzNetworkLedBrightness(CoordinatorEntity[FritzNetworkCoordinator], NumberEntity):
    """The brightness step of the LEDs: 1, 2 and 3 are 20, 50 and 100 % on the box."""

    _attr_has_entity_name = True
    _attr_translation_key = KEY_LED_BRIGHTNESS
    _attr_entity_category = EntityCategory.CONFIG
    _attr_entity_registry_enabled_default = False
    _attr_native_min_value = 1
    _attr_native_max_value = 3
    _attr_native_step = 1

    def __init__(self, coordinator: FritzNetworkCoordinator) -> None:
        super().__init__(coordinator)
        self._attr_unique_id = f"{coordinator.serial}_{KEY_LED_BRIGHTNESS}"
        self._attr_device_info = DeviceInfo(identifiers={(DOMAIN, coordinator.serial)})

    async def async_added_to_hass(self) -> None:
        await super().async_added_to_hass()
        self.async_on_remove(self.coordinator.async_want_led())

    @property
    def available(self) -> bool:
        return super().available and self.coordinator.led is not None

    @property
    def native_value(self) -> int | None:
        return self.coordinator.led["step"] if self.coordinator.led else None

    async def async_set_native_value(self, value: float) -> None:
        await self.coordinator.async_set_led(step=int(value))


class _RingNumber(FritzNetworkRingEntity, NumberEntity):
    """A number of the settings of a ring buffer; it counts from the next start."""

    _attr_mode = NumberMode.BOX
    _attr_native_step = 1
    _setting: str

    def __init__(
        self,
        hass: HomeAssistant,
        entry: FritzNetworkConfigEntry,
        key: str,
        repeater: RepeaterCoordinator | None,
    ) -> None:
        super().__init__(hass, entry, "number", key, repeater)
        self._enable_on_box()

    @property
    def native_value(self) -> int:
        return self._manager.ring_config[self._setting]

    async def async_set_native_value(self, value: float) -> None:
        try:
            self._manager.async_configure(**{self._setting: int(value)})
        except ValueError as err:
            raise ring_refusal(err) from err


class FritzNetworkRingMinutes(_RingNumber):
    _setting = "minutes"
    _attr_device_class = NumberDeviceClass.DURATION
    _attr_native_unit_of_measurement = UnitOfTime.MINUTES
    _attr_native_min_value = RING_MIN_MINUTES
    _attr_native_max_value = RING_MAX_MINUTES

    def __init__(
        self,
        hass: HomeAssistant,
        entry: FritzNetworkConfigEntry,
        repeater: RepeaterCoordinator | None = None,
    ) -> None:
        super().__init__(hass, entry, KEY_RING_MINUTES, repeater)


class FritzNetworkRingSize(_RingNumber):
    _setting = "mb"
    _attr_device_class = NumberDeviceClass.DATA_SIZE
    _attr_native_unit_of_measurement = UnitOfInformation.MEGABYTES
    _attr_native_min_value = 1
    _attr_native_max_value = RING_MAX_MB

    def __init__(
        self,
        hass: HomeAssistant,
        entry: FritzNetworkConfigEntry,
        repeater: RepeaterCoordinator | None = None,
    ) -> None:
        super().__init__(hass, entry, KEY_RING_SIZE, repeater)
