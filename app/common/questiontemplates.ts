// Keep punctuation and wording stable for matching previously used questions.
export interface QuestionTemplate {
    // Variants of the same scenario share a name across template groups.
    // Omit or leave blank to allow reuse within a test.
    readonly name?: string
    readonly text: string
    readonly matchFixedName?: boolean
}

export const proverbTemplates: readonly QuestionTemplate[] = [
    {
        name: 'Fortune Cookie',
        text: 'Hidden inside the fortune cookie was ${this.state.author} encoded using ${cipherAorAn} ${fixedName} cipher${langtext}${operationtext2}.${hinttext}${operationtext}',
    },
    {
        name: 'Morning Announcement',
        text: 'The morning announcement ended with ${this.state.author} encrypted in ${cipherAorAn} ${fixedName} cipher${langtext}${operationtext2}.${hinttext}${operationtext}',
    },
    {
        name: 'Lock Screen',
        text: 'Your phone lock-screen briefly flashed ${this.state.author} in ${cipherAorAn} ${fixedName} cipher${langtext}${operationtext2}.${hinttext}${operationtext}',
    },
    {
        name: 'Mirror Note',
        text: 'A sticky note on the mirror contained ${this.state.author} written in ${cipherAorAn} ${fixedName} cipher${langtext}${operationtext2}.${hinttext}${operationtext}',
    },
    {
        name: 'Receipt',
        text: 'The cafeteria receipt printed ${this.state.author} using the ${fixedName} cipher${langtext}${operationtext2}.${hinttext}${operationtext}',
    },
    {
        name: 'Digital Sign',
        text: 'Every dawn the digital sign displays ${this.state.author} encoded with ${cipherAorAn} ${fixedName} cipher${langtext}${operationtext2}.${hinttext}${operationtext}',
    },
    {
        name: 'Laser Etching',
        text: 'Someone used a laser to etch ${this.state.author} into the window in ${cipherAorAn} ${fixedName} cipher${langtext}${operationtext2}.${hinttext}${operationtext}',
    },
    {
        name: 'Vending Machine',
        text: 'The vending machine gave you a slip with ${this.state.author} hidden in ${cipherAorAn} ${fixedName} cipher${langtext}${operationtext2}.${hinttext}${operationtext}',
    },
    {
        name: 'Calculator Display',
        text: 'Your calculator briefly showed ${this.state.author} encrypted as ${cipherAorAn} ${fixedName} cipher${langtext}${operationtext2}.${hinttext}${operationtext}',
    },
    {
        name: 'Paper Airplane',
        text: 'A paper airplane carried ${this.state.author} encoded using the ${fixedName} cipher${langtext}${operationtext2}.${hinttext}${operationtext}',
    },
    {
        name: 'Hallway Banner',
        text: 'The hallway banner changes daily to ${this.state.author} in ${cipherAorAn} ${fixedName} cipher${langtext}${operationtext2}.${hinttext}${operationtext}',
    },
    {
        name: 'Midnight Printer',
        text: 'At midnight the printer spits out ${this.state.author} encrypted with ${cipherAorAn} ${fixedName} cipher${langtext}${operationtext2}.${hinttext}${operationtext}',
    },
    {
        name: 'Trophy',
        text: 'The bottom of the trophy has ${this.state.author} engraved in ${cipherAorAn} ${fixedName} cipher${langtext}${operationtext2}.${hinttext}${operationtext}',
    },
    {
        name: 'Smartwatch',
        text: 'Your smartwatch notification contained ${this.state.author} in ${cipherAorAn} ${fixedName} cipher${langtext}${operationtext2}.${hinttext}${operationtext}',
    },
    {
        name: 'Gym Scoreboard',
        text: 'The gym scoreboard flashed ${this.state.author} using ${cipherAorAn} ${fixedName} cipher${langtext}${operationtext2}.${hinttext}${operationtext}',
    },
    {
        name: 'QR Code',
        text: 'A mysterious QR code revealed ${this.state.author} encoded in the ${fixedName} cipher${langtext}${operationtext2}.${hinttext}${operationtext}',
    },
    {
        name: 'Ceiling Tiles',
        text: 'The ceiling tile pattern spells ${this.state.author} when read in ${cipherAorAn} ${fixedName} cipher${langtext}${operationtext2}.${hinttext}${operationtext}',
    },
    {
        name: 'Locker Door',
        text: 'Your locker door has ${this.state.author} scratched in ${cipherAorAn} ${fixedName} cipher${langtext}${operationtext2}.${hinttext}${operationtext}',
    },
    {
        name: 'Morning Alert',
        text: 'The morning text alert delivered ${this.state.author} encrypted with ${cipherAorAn} ${fixedName} cipher${langtext}${operationtext2}.${hinttext}${operationtext}',
    },
    {
        name: 'Domino',
        text: 'A single domino on the table showed ${this.state.author} in ${cipherAorAn} ${fixedName} cipher${langtext}${operationtext2}.${hinttext}${operationtext}',
    },
    {
        name: 'Cafeteria Tray',
        text: 'The bottom of the cafeteria tray reveals ${this.state.author} encoded using the ${fixedName} cipher${langtext}${operationtext2}.${hinttext}${operationtext}',
    },
    {
        name: 'Periodic Table Poster',
        text: 'The periodic table poster hides ${this.state.author} in ${cipherAorAn} ${fixedName} cipher${langtext}${operationtext2}.${hinttext}${operationtext}',
    },
    {
        name: 'School ID',
        text: 'Your school ID background contains ${this.state.author} encrypted as ${cipherAorAn} ${fixedName} cipher${langtext}${operationtext2}.${hinttext}${operationtext}',
    },
    {
        name: 'Bus Sign',
        text: 'The bus route sign briefly displayed ${this.state.author} in ${cipherAorAn} ${fixedName} cipher${langtext}${operationtext2}.${hinttext}${operationtext}',
    },
    {
        name: 'Digital Clock',
        text: 'Each day the digital clock flashes ${this.state.author} for exactly ten seconds using ${cipherAorAn} ${fixedName} cipher${langtext}${operationtext2}.${hinttext}${operationtext}',
    },
]

export const plainTemplates: readonly QuestionTemplate[] = [
    {
        text: 'A quote${this.genAuthor()}${langtext} has been encoded using the ${fixedName} cipher${operationtext2} for you to decode.${hinttext}${operationtext}',
    },
    {
        text: 'Solve this quote${this.genAuthor()}${langtext} that has been encoded using the ${fixedName} cipher${operationtext2}.${hinttext}${operationtext}',
    },
    {
        text: 'Decrypt the following ciphertext${langtext} that has been encoded using the ${fixedName} cipher${operationtext2}.${hinttext}${operationtext}',
    },
    {
        text: 'A phrase${this.genAuthor()}${langtext} has been encoded using the ${fixedName} cipher${operationtext2}.${hinttext}${operationtext}',
    },
    {
        text: 'A famous phrase${this.genAuthor()} has been encoded as ${cipherAorAn} ${fixedName} cipher${langtext}${operationtext2}.${hinttext}${operationtext}',
    },
    {
        text: 'A message${langtext}${this.genAuthor()} encrypted${operationtext2} with the ${fixedName} cipher has been received.${hinttext}${operationtext}',
    },
    {
        text: 'The following quote${this.genAuthor()}${langtext} needs to be decoded with the ${fixedName} cipher${operationtext2}.${hinttext}${operationtext}',
    },
]

export const generalTemplates: readonly QuestionTemplate[] = [
    {
        name: 'Paper Note',
        text: 'Someone passed you a piece of paper with this ${fixedName} encoded quote${this.genAuthor()}${langtext}${operationtext2}. ${hinttext}${operationtext}',
    },
    {
        name: 'Old Floppy Disk',
        text: 'While scrolling through an old floppy disk labeled "TOP SECRET", you discovered this quote${this.genAuthor()}${langtext} hidden as ${cipherAorAn} ${fixedName} cipher${operationtext2}.${hinttext}${operationtext}',
    },
    {
        name: 'Robot Vacuum',
        text: "Your robot vacuum just projected this message onto the ceiling. It's a quote${this.genAuthor()}${langtext} encoded using the ${fixedName} cipher${operationtext2}.${hinttext}${operationtext}",
    },
    {
        name: 'QR Code',
        text: 'A mysterious QR code on the back of a cereal box leads to this encrypted quote${this.genAuthor()}${langtext} using the ${fixedName} cipher${operationtext2}.${hinttext}${operationtext}',
    },
    {
        name: 'Melted Vinyl',
        text: 'Etched into the surface of a melted vinyl record, you found this ${fixedName}-encrypted quote${this.genAuthor()}${langtext}${operationtext2}.${hinttext}${operationtext}',
    },
    {
        name: 'Smart Fridge',
        text: "Your smart fridge started flashing this cryptic message at 3 a.m. It's${this.genAuthor()}${langtext} encoded using the ${fixedName} cipher${operationtext2}.${hinttext}${operationtext}",
    },
    {
        name: 'Retro Game',
        text: 'Hidden in the source code of a retro video game, this ${fixedName} ciphertext puzzle${langtext} reveals a quote${this.genAuthor()}${operationtext2}.${hinttext}${operationtext}',
    },
    {
        name: 'Drone Photograph',
        text: "Your drone photographed some weird markings in a parking lot. Turns out it's a quote${this.genAuthor()}${langtext} in ${cipherAorAn} ${fixedName} cipher${operationtext2}.${hinttext}${operationtext}",
    },
    {
        name: 'Telescope',
        text: 'Scratched onto the lens of an abandoned telescope, decode this ${fixedName} ciphertext quote${this.genAuthor()}${langtext}${operationtext2}.${hinttext}${operationtext}',
    },
    {
        name: 'Time Capsule',
        text: 'A time-capsule USB drive from 1983 just auto-opened with this ${fixedName}-encrypted message${this.genAuthor()}${langtext}${operationtext2}.${hinttext}${operationtext}',
    },
    {
        name: 'Fume Hood',
        text: "Your chemistry lab's fume hood started beeping in Morse… but the real puzzle is this ${fixedName} ciphertext quote${this.genAuthor()}${langtext}${operationtext2}.${hinttext}${operationtext}",
    },
    {
        name: '3D Printer',
        text: 'Your 3D printer paused mid-print to extrude this mysterious ${fixedName} ciphertext string${this.genAuthor()}${langtext}${operationtext2}.${hinttext}${operationtext}',
    },
    {
        name: 'Calculator Display',
        text: 'Your graphing calculator won’t stop displaying this ${fixedName} puzzle${this.genAuthor()}${langtext}${operationtext2}.${hinttext}${operationtext}',
    },
    {
        name: 'Microchip',
        text: 'Found on a microchip inside a disassembled robotics kit: ${cipherAorAn} ${fixedName} cipher${this.genAuthor()}${langtext}${operationtext2}.${hinttext}${operationtext}',
    },
    {
        name: 'School Intercom',
        text: "Your school's intercom crackled to life with static… then spelled out this ${fixedName} ciphertext message${this.genAuthor()}${langtext}${operationtext2}.${hinttext}${operationtext}",
    },
    {
        name: 'Vending Machine',
        text: 'A vending machine just dispensed a candy wrapper with this ${fixedName} code${this.genAuthor()}${langtext}${operationtext2}.${hinttext}${operationtext}',
    },
    {
        name: 'Retainer Case',
        text: "Your lab partner's retainer case clicked open to reveal this ${fixedName}-encrypted quote${this.genAuthor()}${langtext}${operationtext2}.${hinttext}${operationtext}",
    },
    {
        name: 'Study Hall Desk',
        text: 'Found taped under a desk in study hall: ${cipherAorAn} ${fixedName} ciphertext puzzle${this.genAuthor()}${langtext}${operationtext2}.${hinttext}${operationtext}',
    },
    {
        name: 'Balloon Release',
        text: 'A mysterious balloon release at the science fair carried this ${fixedName} banner${this.genAuthor()}${langtext}${operationtext2}.${hinttext}${operationtext}',
    },
    {
        name: 'Burner Flame',
        text: "Your Bunsen burner's flame suddenly spelled this ${fixedName} ciphertext message${this.genAuthor()}${langtext}${operationtext2}.${hinttext}${operationtext}",
    },
    {
        name: 'Grading Portal',
        text: "A glitch in the school's grading portal displayed this ${fixedName} string${this.genAuthor()}${langtext}${operationtext2}.${hinttext}${operationtext}",
    },
    {
        name: 'Whiteboard',
        text: 'Scrawled in dry-erase marker on the whiteboard after hours: this ${fixedName} encoded quote${this.genAuthor()}${langtext}${operationtext2}.${hinttext}${operationtext}',
    },
    {
        name: 'Microscope Slide',
        text: 'Your microscope slide prep strangely revealed this ${fixedName} ciphertext message${this.genAuthor()}${langtext}${operationtext2}.${hinttext}${operationtext}',
    },
    {
        name: 'Dissected Frog',
        text: "Found inside a dissected frog's stomach (plastic, don’t worry): this ${fixedName} ciphertext note${this.genAuthor()}${langtext}${operationtext2}.${hinttext}${operationtext}",
    },
    {
        name: 'Message in a Bottle',
        text: "A message in a bottle washed up in the school's decorative fountain—decode this ${fixedName} ciphertext${this.genAuthor()}${langtext}${operationtext2}.${hinttext}${operationtext}",
    },
    {
        name: 'Lava Lamp',
        text: 'Your lava lamp started bubbling in ${fixedName} ciphertext code${this.genAuthor()}${langtext}${operationtext2}.${hinttext}${operationtext}',
    },
    {
        name: 'Computer Screen',
        text: 'A message flashes briefly on a malfunctioning computer screen. It turns out to be a quote${this.genAuthor()}${langtext} written in ${cipherAorAn} ${fixedName} cipher${operationtext2}.${hinttext}${operationtext}',
    },
    {
        name: 'Stone Tablet',
        text: "Archaeologists unearth a stone tablet inscribed with a message. It's a quote${this.genAuthor()}${langtext} encoded as ${cipherAorAn} ${fixedName} cipher${operationtext2}.${hinttext}${operationtext}",
    },
    {
        name: 'Radio Signal',
        text: 'You intercept a mysterious radio signal. Decoding it reveals a quote${this.genAuthor()}${langtext} encrypted as ${cipherAorAn} ${fixedName} cipher${operationtext2}.${hinttext}${operationtext}',
    },
    {
        name: 'Whiteboard',
        text: "A message was left on the whiteboard after science club. It's a quote${this.genAuthor()}${langtext} encoded using ${cipherAorAn} ${fixedName} cipher${operationtext2}.${hinttext}${operationtext}",
    },
    {
        name: 'Telescope',
        text: 'While repairing an old telescope, you find a note hidden in the tube. The message is a quote${this.genAuthor()}${langtext} written in ${cipherAorAn} ${fixedName} cipher${operationtext2}.${hinttext}${operationtext}',
    },
    {
        name: 'School Lab',
        text: "Someone left this coded message in the school lab. You are told it's a quote${this.genAuthor()}${langtext} encoded with ${cipherAorAn} ${fixedName} cipher${operationtext2}.${hinttext}${operationtext}",
    },
    {
        name: 'Time Capsule',
        text: "A fragment of text is discovered in a time capsule from 1965. It's a quote${this.genAuthor()}${langtext} encrypted as ${cipherAorAn} ${fixedName} cipher${operationtext2}.${hinttext}${operationtext}",
    },
    {
        name: 'Satellite Transmission',
        text: 'The message below was intercepted from an experimental satellite transmission. It contains a quote${this.genAuthor()}${langtext}, encoded as ${cipherAorAn} ${fixedName} cipher${operationtext2}.${hinttext}${operationtext}',
    },
    {
        name: 'Email Draft',
        text: "You open a forgotten email draft saved in the school's computer system. It holds a quote${this.genAuthor()}${langtext} encoded in ${cipherAorAn} ${fixedName} cipher${operationtext2}.${hinttext}${operationtext}",
    },
    {
        name: 'Science Textbook',
        text: 'A weathered note is found inside an old science textbook. The writing appears to be a quote${this.genAuthor()}${langtext} encoded as ${cipherAorAn} ${fixedName} cipher${operationtext2}.${hinttext}${operationtext}',
    },
    {
        name: 'Lab Bench Riddle',
        text: "A riddle is discovered taped under a chemistry lab bench. It's a quote${this.genAuthor()}${langtext}, encrypted as ${cipherAorAn} ${fixedName} cipher${operationtext2}.${hinttext}${operationtext}",
    },
    {
        name: 'Anonymous Text',
        text: "You get an anonymous text message containing a coded passage. It's said to be a quote${this.genAuthor()}${langtext}, encrypted with ${cipherAorAn} ${fixedName} cipher${operationtext2}.${hinttext}${operationtext}",
    },
    {
        name: 'Explorer Journal',
        text: "An explorer's journal mentions a “hidden truth” encoded below. It turns out to be a quote${this.genAuthor()}${langtext}, written in ${cipherAorAn} ${fixedName} cipher${operationtext2}.${hinttext}${operationtext}",
    },
    {
        name: 'Physics Experiment',
        text: "While analyzing the background noise from a physics experiment, you detect this pattern. It's a quote${this.genAuthor()}${langtext}, encoded using ${cipherAorAn} ${fixedName} cipher${operationtext2}.${hinttext}${operationtext}",
    },
    {
        name: 'Old Floppy Disk',
        text: "You stumble across this encoded text on an old floppy disk labeled “Project Discovery.” It's a quote${this.genAuthor()}${langtext} encoded as ${cipherAorAn} ${fixedName} cipher${operationtext2}.${hinttext}${operationtext}",
    },
    {
        name: 'Library Book',
        text: 'A note falls out of a borrowed library book. The message is a quote${this.genAuthor()}${langtext}, written as ${cipherAorAn} ${fixedName} cipher${operationtext2}.${hinttext}${operationtext}',
    },
    {
        name: 'Copy Machine',
        text: "Someone left a paper with the message below on the copy machine in the office. It's a quote${this.genAuthor()}${langtext}, encoded as ${cipherAorAn} ${fixedName} cipher${operationtext2}.${hinttext}${operationtext}",
    },
    {
        name: 'Deep Space Data',
        text: "Astronomers notice this repeating sequence in deep-space data. It's actually a quote${this.genAuthor()}${langtext}, encoded with ${cipherAorAn} ${fixedName} cipher${operationtext2}.${hinttext}${operationtext}",
    },
    {
        name: 'Invisible Ink',
        text: "You find this encoded line written in invisible ink on a lab safety poster. It's a quote${this.genAuthor()}${langtext}, written in ${cipherAorAn} ${fixedName} cipher${operationtext2}.${hinttext}${operationtext}",
    },
    {
        name: 'Fortune Cookie',
        text: 'A coded message is discovered inside a fortune cookie. It turns out to be a quote${this.genAuthor()}${langtext}, encoded using ${cipherAorAn} ${fixedName} cipher${operationtext2}.${hinttext}${operationtext}',
    },
    {
        name: 'Code Comments',
        text: "While debugging a program, you find this hidden in the comments. It's a quote${this.genAuthor()}${langtext}, encrypted with ${cipherAorAn} ${fixedName} cipher${operationtext2}.${hinttext}${operationtext}",
    },
    {
        name: 'Science Fair Logs',
        text: "Your science fair project logs contain a mysterious string of letters. It's a quote${this.genAuthor()}${langtext}, encoded as ${cipherAorAn} ${fixedName} cipher${operationtext2}.${hinttext}${operationtext}",
    },
    {
        name: '3D Printer',
        text: "Someone has left a coded message on the classroom 3D printer's display. You’re told it's a quote${this.genAuthor()}${langtext}, written in ${cipherAorAn} ${fixedName} cipher${operationtext2}.${hinttext}${operationtext}",
    },
    {
        name: 'Microscope Slide',
        text: "You uncover this encoded note tucked behind a microscope slide. It's a quote${this.genAuthor()}${langtext}, written in ${cipherAorAn} ${fixedName} cipher${operationtext2}.${hinttext}${operationtext}",
    },
    {
        name: 'Physics Exam',
        text: "This coded passage was discovered in the margin of a physics exam from years ago. It's a quote${this.genAuthor()}${langtext}, encrypted as ${cipherAorAn} ${fixedName} cipher${operationtext2}.${hinttext}${operationtext}",
    },
    {
        name: 'Field Trip Plaque',
        text: 'During a field trip, you notice these strange markings on a metal plaque. They represent a quote${this.genAuthor()}${langtext}, encoded using ${cipherAorAn} ${fixedName} cipher${operationtext2}.${hinttext}${operationtext}',
    },
    {
        name: 'Test Tube Rack',
        text: "You find an encoded message in the test tube rack, written on masking tape. It's a quote${this.genAuthor()}${langtext}, written in ${cipherAorAn} ${fixedName} cipher${operationtext2}.${hinttext}${operationtext}",
    },
    {
        name: 'Confidential Envelope',
        text: "This coded note is discovered inside a sealed envelope labeled “Confidential.” It's a quote${this.genAuthor()}${langtext}, encoded using ${cipherAorAn} ${fixedName} cipher${operationtext2}.${hinttext}${operationtext}",
    },
    {
        name: 'Science Broadcast',
        text: 'You receive this puzzling text during a live science broadcast. It contains a quote${this.genAuthor()}${langtext}, encrypted as ${cipherAorAn} ${fixedName} cipher${operationtext2}.${hinttext}${operationtext}',
    },
    {
        name: 'Chalkboard',
        text: "Someone left this encrypted quote scribbled on the chalkboard before class began. It's a quote${this.genAuthor()}${langtext}, written as ${cipherAorAn} ${fixedName} cipher${operationtext2}.${hinttext}${operationtext}",
    },
    {
        name: 'Calculator Display',
        text: 'This string of symbols appears on the display of a malfunctioning calculator. It hides a quote${this.genAuthor()}${langtext}, encoded as ${cipherAorAn} ${fixedName} cipher${operationtext2}.${hinttext}${operationtext}',
    },
    {
        name: 'Mysterious Postcard',
        text: 'A mysterious postcard arrives from an unknown sender. It contains a coded quote${this.genAuthor()}${langtext}, written in ${cipherAorAn} ${fixedName} cipher${operationtext2}.${hinttext}${operationtext}',
    },
    {
        name: 'Robot Prototype',
        text: "An old robot prototype suddenly prints this encoded text. It's a quote${this.genAuthor()}${langtext}, encrypted using ${cipherAorAn} ${fixedName} cipher${operationtext2}.${hinttext}${operationtext}",
    },
    {
        name: 'Lab Stool',
        text: 'You find a coded sequence scratched into the surface of a lab stool. It turns out to be a quote${this.genAuthor()}${langtext}, written in ${cipherAorAn} ${fixedName} cipher${operationtext2}.${hinttext}${operationtext}',
    },
    {
        name: 'Paper Strip',
        text: "The janitor found this strange paper strip under a Bunsen burner. It's a quote${this.genAuthor()}${langtext}, encoded with ${cipherAorAn} ${fixedName} cipher${operationtext2}.${hinttext}${operationtext}",
    },
    {
        name: 'Calculator Back',
        text: "Your lab partner discovered this pattern on the back of a graphing calculator. It's a quote${this.genAuthor()}${langtext}, encoded as ${cipherAorAn} ${fixedName} cipher${operationtext2}.${hinttext}${operationtext}",
    },
    {
        name: 'Future Message',
        text: "You receive this cryptic message from the future through an online time capsule. It's a quote${this.genAuthor()}${langtext}, written in ${cipherAorAn} ${fixedName} cipher${operationtext2}.${hinttext}${operationtext}",
    },
    {
        name: 'DNA Sequence',
        text: 'The encoded message below was inserted into the DNA sequence of a synthetic organism. It translates to a quote${this.genAuthor()}${langtext}, encrypted using ${cipherAorAn} ${fixedName} cipher${operationtext2}.${hinttext}${operationtext}',
    },
    {
        name: 'Document Footer',
        text: "A strange code appears in the footer of a document you print from the lab computer. It's a quote${this.genAuthor()}${langtext}, encoded in ${cipherAorAn} ${fixedName} cipher${operationtext2}.${hinttext}${operationtext}",
    },
    {
        name: 'Trophy',
        text: "Someone taped a piece of paper with this sequence onto the back of a trophy from last year's Science Olympiad. It's a quote${this.genAuthor()}${langtext}, written using ${cipherAorAn} ${fixedName} cipher${operationtext2}.${hinttext}${operationtext}",
    },
    {
        name: 'Invisible Ink',
        text: 'A coded message appears after you shine a UV light on a classroom poster. It turns out to be a quote${this.genAuthor()}${langtext}, encrypted using ${cipherAorAn} ${fixedName} cipher${operationtext2}.${hinttext}${operationtext}',
    },
    {
        name: 'Sidewalk Chalk',
        text: "This code is found written in chalk on the sidewalk outside the science building. It's a quote${this.genAuthor()}${langtext}, written in ${cipherAorAn} ${fixedName} cipher${operationtext2}.${hinttext}${operationtext}",
    },
]

export const keywordHint: QuestionTemplate = {
    text: 'Solve this ${fixedName} cipher${this.genAuthor()}${langtext}${operationtext2}.${hinttext}${operationtext}',
}

export const standardHint: QuestionTemplate = {
    text: 'Solve this ${fixedName} cipher ${this.genAuthor()}${langtext}${operationtext2}.${hinttext}',
}

export const authorTemplates: readonly QuestionTemplate[] = [
    {
        name: 'Famous Author',
        text: 'The world-renowned ${this.state.author} has been heard to say the following phrase that has been encoded using the ${fixedName} cipher${langtext}${operationtext2}.${hinttext}${operationtext}',
    },
    {
        name: 'Famous Author',
        text: 'The world-famous ${this.state.author} was often heard to say the following phrase that has been encoded as ${cipherAorAn} ${fixedName} cipher${langtext}${operationtext2}.${hinttext}${operationtext}',
    },
    {
        name: 'Famous Author',
        text: 'Internationally known ${this.state.author} offers us some advice that has been encoded as ${cipherAorAn} ${fixedName} cipher${langtext}${operationtext2}.${hinttext}${operationtext}',
    },
    {
        name: 'Famous Author',
        text: 'Known around the world, ${this.state.author} offers an observation that has been encoded as ${cipherAorAn} ${fixedName} cipher${langtext}${operationtext2}.${hinttext}${operationtext}',
    },
    {
        name: 'Room Search',
        text: "After a thorough search of a room, the following were found on scraps of paper. You are told it's a quote by ${this.state.author} encoded as ${cipherAorAn} ${fixedName} cipher${langtext}${operationtext2}.${hinttext}${operationtext}",
    },
    {
        name: 'Cave Wall',
        text: "The wall of a cave has some interesting marks etched on it. You are told that it's a quote by ${this.state.author} encoded as ${cipherAorAn} ${fixedName} cipher${langtext}${operationtext2}.${hinttext}${operationtext}",
    },
    {
        name: 'Hollow Log',
        text: "A hollow log has something carved into the bark. You are told that it's a quote by ${this.state.author} encoded as ${cipherAorAn} ${fixedName} cipher${langtext}${operationtext2}.${hinttext}${operationtext}",
    },
    {
        name: 'Intercepted Transmission',
        text: "You intercepted this transmission from a rogue weather balloon. Decode the ${fixedName} ciphertext version${langtext} of ${this.state.author}'s famous words${operationtext2}.${hinttext}${operationtext}",
    },
    {
        name: 'Laser Message',
        text: "A laser-etched message on the inside of a geode's crystal reads: solve this ${fixedName} version${langtext} of ${this.state.author}'s wisdom${operationtext2}.${hinttext}${operationtext}",
    },
    {
        name: 'Hollow Periodic Table',
        text: "Found inside a hollowed-out periodic table book: ${cipherAorAn} ${fixedName} cipher${langtext} hides ${this.state.author}'s insight${operationtext2}.${hinttext}${operationtext}",
    },
    {
        name: 'Planetarium Hologram',
        text: "A glitchy hologram in the school planetarium displays this ${fixedName} version${langtext} of ${this.state.author}'s words${operationtext2}.${hinttext}${operationtext}",
    },
    {
        name: 'Glowing Ink',
        text: 'Written in glow-in-the-dark ink on the ceiling of the bio lab, uncover this ${fixedName} ciphertext quote by ${this.state.author}${langtext}${operationtext2}.${hinttext}${operationtext}',
    },
    {
        name: 'Ice Core',
        text: 'Frozen inside an ice core sample from Antarctica: ${cipherAorAn} ${fixedName} ciphertext message${langtext} by ${this.state.author}${operationtext2}.${hinttext}${operationtext}',
    },
    {
        name: 'Lock Screen',
        text: "A mysterious app update added this ${fixedName} lock screen${langtext}—it's actually ${this.state.author}'s quote${operationtext2}.${hinttext}${operationtext}",
    },
    {
        name: 'Laser Pointer',
        text: 'Projected by a broken laser pointer during physics class, solve this ${fixedName} ciphertext quote${langtext} from ${this.state.author}${operationtext2}.${hinttext}${operationtext}',
    },
    {
        name: 'Overhead Projector',
        text: "The school's ancient overhead projector flickered and burned this ${fixedName} ciphertext message${langtext} onto the screen—decode the words from ${this.state.author}${operationtext2}.${hinttext}${operationtext}",
    },
    {
        name: 'Calculator Display',
        text: "Your solar-powered calculator started flashing this ${fixedName} ciphertext sequence${langtext}—it's ${this.state.author}'s words${operationtext2}.${hinttext}${operationtext}",
    },
    {
        name: 'Cafeteria Tray',
        text: "Etched into the bottom of the cafeteria's mystery-cookie tray: ${cipherAorAn} ${fixedName} ciphertext quote by ${this.state.author}${langtext}${operationtext2}.${hinttext}${operationtext}",
    },
    {
        name: 'Library Book',
        text: 'Hidden in the margin of a library book on black holes: decode this ${fixedName} ciphertext version${langtext} of ${this.state.author}${operationtext2}.${hinttext}${operationtext}',
    },
    {
        name: 'Gym Scoreboard',
        text: "The gym's scoreboard glitched during dodgeball to show this ${fixedName} cipher${langtext} by ${this.state.author}${operationtext2}.${hinttext}${operationtext}",
    },
    {
        name: 'Chromebook Login',
        text: "Your school-issued Chromebook's login screen hijacked itself with this ${fixedName} ciphertext quote${langtext} from ${this.state.author}${operationtext2}.${hinttext}${operationtext}",
    },
    {
        name: 'Marching Band',
        matchFixedName: true,
        text: "The marching band's sheet music rearranged itself into a weird, ${fixedName} cipher-looking pattern${langtext}—it's a quote by ${this.state.author} encoded${operationtext2}.${hinttext}${operationtext}",
    },
    {
        name: 'Lab Notebook',
        text: 'You discover a scrap of paper tucked inside an old lab notebook. It contains a quote by ${this.state.author} encoded as ${cipherAorAn} ${fixedName} cipher${langtext}${operationtext2}.${hinttext}${operationtext}',
    },
    {
        name: 'Chemistry Reference',
        text: "You find this encoded quote written inside the cover of a chemistry reference book. It's attributed to ${this.state.author}, encoded as ${cipherAorAn} ${fixedName} cipher${langtext}${operationtext2}.${hinttext}${operationtext}",
    },
]

export const anonymousTemplates: readonly QuestionTemplate[] = [
    {
        name: 'Room Search',
        text: "Upon searching a room, the following were found on scraps of paper. You realize it's encoded as ${cipherAorAn} ${fixedName} cipher${langtext}${operationtext2}.${hinttext}${operationtext}",
    },
    {
        name: 'Cave Wall',
        text: "You came across the following written on a wall in a cave. You notice that it's encoded as ${cipherAorAn} ${fixedName} cipher${langtext}${operationtext2}.${hinttext}${operationtext}",
    },
    {
        name: 'Hollow Log',
        text: "You found the following carved into the bark of a hollow log. You recognize that it's encoded as ${cipherAorAn} ${fixedName} cipher${langtext}${operationtext2}.${hinttext}${operationtext}",
    },
]

export const plainCryptarithmTemplates: readonly QuestionTemplate[] = [
    {
        text: 'Solve this ${fixedName}.${operationtext}',
    },
    {
        text: 'Solve this ${fixedName} for the values ${solvalues}.',
    },
    {
        text: 'Solve the ${fixedName} below.${operationtext}',
    },
    {
        text: 'Solve the following ${fixedName} to decode the values ${solvalues}.',
    },
]

export const cryptarithmTemplates: readonly QuestionTemplate[] = [
    {
        name: 'Math Worksheet',
        text: 'A math worksheet was found with this ${fixedName} on it.${operationtext}',
    },
    {
        name: 'Whiteboard',
        text: 'Someone left this ${fixedName} on the whiteboard.${operationtext}',
    },
    {
        name: 'Calculator Display',
        text: 'Your calculator display glitched and showed this ${fixedName}.${operationtext}',
    },
    {
        name: 'Math Club',
        text: 'The math club hid the answer to their latest challenge in this ${fixedName}.${operationtext}',
    },
    {
        name: 'Substitute Teacher',
        text: 'A substitute teacher left this ${fixedName} on the board for the class to solve.${operationtext}',
    },
    {
        name: 'Receipt',
        text: 'Scribbled on the back of a receipt, you find this ${fixedName}.${operationtext}',
    },
    {
        name: 'Lab Drawer',
        text: 'While cleaning out a lab drawer, you find a scrap of paper with this ${fixedName} on it.${operationtext}',
    },
    {
        name: 'Puzzle Corner',
        text: 'The puzzle corner of the school newspaper features this ${fixedName}.${operationtext}',
    },
    {
        name: 'Robot Tutor',
        text: 'A robot math tutor locked its answer key behind this ${fixedName}.${operationtext}',
    },
    {
        name: 'Lab Partner Challenge',
        text: 'Your lab partner sent you this ${fixedName} as a challenge.${operationtext}',
    },
    {
        name: 'Science Club Safe',
        text: 'The combination to the science club safe is hidden in this ${fixedName}.${operationtext}',
    },
]

export const baconianSymbols: QuestionTemplate = {
    name: 'Baconian Symbols',
    text: 'The following symbols encode a phrase${this.genAuthor()} using a Baconian alphabet${langtext}.${hinttext} What does it say?',
}

export const baconianAuthor: QuestionTemplate = {
    name: 'Tomb Prank',
    text: 'The following odd symbols were found when a tomb was opened, but you recognized it as the handiwork of a prankster who scratched a quote by ${this.state.author} on the wall using a Baconian alphabet${langtext}.${hinttext} What does it say?',
}

export const baconianTomb: QuestionTemplate = {
    name: 'Tomb Prank',
    text: 'The following odd symbols were found when a tomb was opened, but you recognized it as the handiwork of a prankster who scratched it on the wall using a Baconian alphabet${langtext}.${hinttext} What does it say?',
}

export const baconianHeadlines: QuestionTemplate = {
    name: 'Strange Headlines',
    text: 'The following strange headlines encode a phrase${this.genAuthor()} using a Baconian alphabet${langtext}.${hinttext} What does it say?',
}

export const cryptarithmOperation = ' What do the values ${solvalues} decode to?'

// Include the operation so "Solve this ${fixedName}.${operationtext}" cannot
// match every custom question beginning with "Solve this".
export const validationTemplates: readonly QuestionTemplate[] = [
    ...proverbTemplates,
    ...plainTemplates,
    ...generalTemplates,
    ...authorTemplates,
    ...anonymousTemplates,
    ...plainCryptarithmTemplates.map(({ name, text }) => ({
        name,
        text: text.replace('${operationtext}', cryptarithmOperation),
    })),
    ...cryptarithmTemplates,
    baconianSymbols,
    baconianAuthor,
    baconianTomb,
    baconianHeadlines,
    keywordHint,
    standardHint,
]
