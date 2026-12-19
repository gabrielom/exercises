package exercises.core

/**
 * The fixed catalog: every exercise and the Corpo routine. The values are in
 * CatalogData.kt, which tools/gen-catalog.mjs writes from the classic app's
 * js/data.js. Nothing in the catalog is typed by hand here.
 */
class Exercise(
    val id: String,
    /** "gym", "stretch" or "cal". */
    val cat: String,
    val group: String?,
    val name: String,
    /** The Portuguese name from the gym programme. */
    val pt: String?,
    /** Kilograms in the programme. Null means the exercise has no weight at all. */
    val weight: Double?,
    /** "reps" or "time". */
    val mode: String,
    /** Repetitions, or seconds for a timed exercise. */
    val target: Double,
    /** Prescribed sets. Null counts as one. */
    val sets: Double?,
    /** Done once on each side. */
    val side: Boolean,
    val cue: String?,
)

class Slot(val ex: String, /** "L", "R" or null. */ val side: String?, val block: String)

class Series(val id: String, val name: String, val tip: String?, val blocks: List<String>, val slots: List<Slot>)

class BlockItem(val ex: String, val bothSides: Boolean)

class Block(val name: String, val sources: List<String>, val items: List<BlockItem>)

class Routine(
    val id: String,
    val name: String,
    val tagline: String,
    /** Seconds of each hold, and of the rest after it. */
    val hold: Double,
    val rest: Double,
    val series: List<Series>,
    val blocks: List<Block>,
) {
    val slotSeconds: Double get() = hold + rest
    val slotCount: Int get() = series.sumOf { it.slots.size }
    fun seriesById(id: String): Series? = series.firstOrNull { it.id == id }
}

object Catalog {
    val categories: Map<String, String> get() = CatalogData.categories
    val gymGroups: Map<String, String> get() = CatalogData.gymGroups
    val groupFocus: Map<String, String> get() = CatalogData.groupFocus
    val stretchGroups: Map<String, String> get() = CatalogData.stretchGroups
    val exercises: List<Exercise> get() = CatalogData.exercises
    val routine: Routine get() = CatalogData.routine

    private val index: Map<String, Exercise> by lazy { exercises.associateBy { it.id } }

    fun byId(id: String): Exercise? = index[id]

    /**
     * The sub-groups of a category, by id and in the order they show: the
     * séries of Gym and the blocks of Stretching. Null for a category that
     * has none, and for "all".
     */
    fun groupsOf(category: String): Map<String, String>? = when (category) {
        "gym" -> gymGroups
        "stretch" -> stretchGroups
        else -> null
    }

    /** Where an exercise's figure is, relative to the app. */
    fun imageFor(id: String): String = "img/gen/$id.webp"
}
