# SRS: Karmanjahni Shipment and Inventory Tracking System

Software Requirements Specification for Karmanjahni Company Limited. A worked example from the UWI COMP2140 project (2026), in the Agentsar SRS format. Rules: `_shared/srs-standard.md`.

| Version | Author | What changed | Date |
|---|---|---|---|
| 1.0 | COMP2140 project team | First version | 2026-10-31 |
| 1.1 | COMP2140 project team | Refined from feedback | 2026-11-23 |

## 1 Overall description

### 1.1 Product context and need
Karmanjahni Company Limited is a dealership that imports used cars, trucks, buses and heavy farm and service equipment from Japan, the US, Singapore, Thailand and Europe. Tracking international shipments is slow because transit schedules change with the weather, so staff struggle to give customers a shipment's status quickly. Customers are left without accurate answers, which risks the dealership's reputation. The system will bring inventory and shipment tracking into one place so staff can answer at once.

### 1.2 Product functionality
1. Shipment and inventory tracking: look up a vehicle's logged transit status and estimated arrival by Bill of Lading number.
2. Data entry: the purchasing department logs units by hand once a deposit is paid.
3. Mobile portability: works fully on tablets so sales staff can show specs, mileage and photos on the lot.
4. Customer interface: a website-like view where customers search for vehicles and see incoming stock.
5. Dynamic pricing estimates: estimated prices that account for exchange rates and government duty by engine CC size.
6. Status and ETA updating: authorised staff change a shipment's status and arrival date when suppliers tell them.

### 1.3 Stakeholders and users
1. Owner: finances the business and buys distinctive, high-feature vehicles. Sees all inventory, shipment and pricing records.
2. Purchasing manager: enters vehicles once a deposit is paid and updates transit statuses.
3. Sales staff: use tablets to show specifications, mileage and photos to walk-in customers.
4. Customers: browse available and incoming stock, estimated arrival and prices in a separate, restricted view.
5. Internal staff: marketing, detailing and servicing, and fitness valuation staff who follow up with customers and need to see the stock.

### 1.4 Operating environment
A web application, fully usable on iOS and Android tablets for sales staff on the lot. Customers use desktop and mobile browsers.

### 1.5 Design and implementation constraints
1. Mobile: the interface must suit tablet screens so sales staff can show specs and photos standing with a customer.
2. External variables: dynamic pricing depends on changing exchange rates and CC-based government duty, which must be kept up to date.
3. Separate views: customers only ever see the restricted public interface, never internal purchasing or tracking data.

### 1.6 Assumptions and dependencies
Assumptions:
1. The car lot has reliable internet or Wi-Fi for the tablets.
2. Duty rules by engine CC size stay predictable enough to calculate.

Dependencies:
1. Tracking is only as accurate as the purchasing manager's or authorised staff's updates when suppliers report delays or arrivals.

## 2 Specific requirements

### 2.1 External interfaces
- Hardware: standard touch-screen tablets (iPad, Android) on the lot.
- Software: modern browsers on desktop (purchasing manager) and mobile (sales staff and customers).
- Communications: HTTPS between the interfaces and the central database.

### 2.2 Use cases

#### UC-01: Log Vehicle Inventory
- Description: the purchasing manager enters a newly purchased vehicle.
- Pre-condition: a deposit has been paid and the purchasing manager is signed in to the admin interface.
- Basic flow:
  1. The purchasing manager chooses Add Unit.
  2. They enter specifications, the Bill of Lading number, purchase details and photos.
  3. The system checks the entries and saves the record.
- Alternate flows: none.
- Post-condition: the vehicle is logged and trackable.

#### UC-02: Track Shipment Status
- Description: staff check a vehicle's shipping status and estimated arrival.
- Pre-condition: the vehicle is logged with a valid Bill of Lading number.
- Basic flow:
  1. Staff enter the Bill of Lading number in the tracking search.
  2. The system finds the shipment record.
  3. The system shows the estimated arrival and whether it is on time or delayed.
- Alternate flows: the number is not found; the system says so.
- Post-condition: staff see current tracking information.

#### UC-03: View Vehicle Specifications
- Description: sales staff show mileage, photos and specs on a tablet on the lot.
- Pre-condition: the salesperson is signed in on a tablet.
- Basic flow:
  1. They search for or pick a vehicle.
  2. The system loads its profile.
  3. The system shows photos, mileage and specifications.
- Alternate flows: none.
- Post-condition: the salesperson has shown the vehicle to the customer.

#### UC-04: Browse Inventory
- Description: a customer searches for available or incoming vehicles.
- Pre-condition: the customer opens the public interface.
- Basic flow:
  1. The customer types a search or picks make and model filters.
  2. The system filters the inventory.
  3. The system shows matching vehicles with estimated prices and arrival times.
- Alternate flows: nothing matches; the system says so.
- Post-condition: the customer sees matching stock.

#### UC-05: View Dynamic Pricing
- Description: the system estimates a vehicle's price from duty and exchange rate.
- Pre-condition: a vehicle profile is open and current duty and exchange rates are stored.
- Basic flow:
  1. The user opens a vehicle profile.
  2. The system gets the base price, the CC duty and the current exchange rate.
  3. The system shows the estimated local price.
- Alternate flows: none.
- Post-condition: the estimated price is shown.

#### UC-06: Update Shipment Status
- Description: authorised staff change a shipment's status and ETA from a supplier update.
- Pre-condition: the vehicle is logged with a Bill of Lading number and the staff member is signed in.
- Basic flow:
  1. Staff find the shipment by Bill of Lading number.
  2. They set the status (In Transit, Delayed or Arrived) and edit the ETA.
  3. The system saves the change.
- Alternate flows: none.
- Post-condition: the new status shows everywhere in the system.

### 2.3 System features

#### F-01: Shipment and Inventory Tracking
- Use case: UC-02
- Rationale: staff can check a shipment at once without calling suppliers or searching messages.
- Depends on: F-02, F-06
- Priority: High
- Owner: project team
- User requirement: The system shall let staff look up a vehicle by Bill of Lading number to see its logged transit status and estimated arrival.
- System requirements:
  - SR-1: The system shall query the database by the given Bill of Lading number.
  - SR-2: The system shall show the saved status and estimated arrival date.
  - SR-3: The system shall visibly flag a shipment marked as delayed.
- Acceptance criteria:
  - AC-1 [SR-1, SR-2]: Entering an existing Bill of Lading number shows exactly the stored status and ETA.
  - AC-2 [SR-3]: A shipment marked "Delayed" is highlighted in the interface.
- Test scenarios:
  - TS-1 [AC-1]: Verify that an existing Bill of Lading number shows the stored status and arrival date.
  - TS-2 [AC-1]: Verify that a non-existent or blank number shows "Shipment not found".
  - TS-3 [AC-2]: Verify that a shipment marked "Delayed" shows its status highlighted.
  - TS-4 [AC-2]: Verify that a shipment "In Transit" on time is not highlighted.

#### F-02: Manual Data Entry
- Use case: UC-01
- Rationale: purchasing must enter a vehicle before it can be tracked or advertised.
- Depends on: none
- Priority: High
- Owner: project team
- User requirement: The system shall let the purchasing department log a unit by hand once its deposit is paid.
- System requirements:
  - SR-1: The system shall provide an entry form for vehicle specifications and photos.
  - SR-2: The system shall require confirmation that the deposit is paid before saving an active record.
  - SR-3: The system shall save the checked vehicle and shipment record to the database.
- Acceptance criteria:
  - AC-1 [SR-1, SR-3]: Submitting the form creates a new vehicle record.
  - AC-2 [SR-2]: An active record cannot be saved unless the deposit is marked paid.
- Test scenarios:
  - TS-1 [AC-1]: Verify that a complete form with photos and deposit marked paid saves and appears in the inventory.
  - TS-2 [AC-1]: Verify that a form missing required fields is rejected with the fields highlighted.
  - TS-3 [AC-2]: Verify that ticking "Deposit Paid" and submitting activates the vehicle.
  - TS-4 [AC-2]: Verify that saving with "Deposit Paid" unticked is refused with a deposit-required warning.

#### F-03: Mobile Portability Access
- Use case: UC-03
- Rationale: sales staff need vehicle details while with customers on the lot.
- Depends on: F-02
- Priority: High
- Owner: project team
- User requirement: The system shall let sales staff view a vehicle's specs, mileage and photos on a tablet.
- System requirements:
  - SR-1: The interface shall adapt to tablet screen sizes.
  - SR-2: The system shall show photo galleries and specifications in a touch-friendly layout.
  - SR-3: The system shall load the mileage and features of the chosen vehicle.
- Acceptance criteria:
  - AC-1 [SR-1]: On a tablet the layout fits the screen with no sideways scrolling.
  - AC-2 [SR-2]: Users can move through photos and specifications by touch.
  - AC-3 [SR-3]: Opening a vehicle shows its mileage and photos straight away.
- Test scenarios:
  - TS-1 [AC-1]: Verify that the interface fits iPad and Android tablet sizes without sideways scrolling.
  - TS-2 [AC-2]: Verify that the photo gallery and specifications work by touch on a tablet.
  - TS-3 [AC-3]: Verify that choosing a vehicle shows its correct mileage and photos.

#### F-04: Customer Interface Search
- Use case: UC-04
- Rationale: customers check stock and timelines themselves, so staff get fewer calls.
- Depends on: F-01
- Priority: Medium
- Owner: project team
- User requirement: The system shall give customers a website-like search for vehicles, including incoming stock.
- System requirements:
  - SR-1: The system shall provide a search filtering by make and model.
  - SR-2: The system shall list matching available and incoming vehicles.
  - SR-3: The system shall leave sensitive internal data out of this view.
- Acceptance criteria:
  - AC-1 [SR-1, SR-2]: Searching a model lists only matching vehicles.
  - AC-2 [SR-3]: The customer view shows estimated timelines but not purchase costs.
- Test scenarios:
  - TS-1 [AC-1]: Verify that searching a model filters the list to that model.
  - TS-2 [AC-1]: Verify that a make or model with no stock shows "No matching vehicles found".
  - TS-3 [AC-2]: Verify that no internal financial data appears in customer results.
  - TS-4 [AC-2]: Verify that a customer trying to reach purchase costs is refused.

#### F-05: Dynamic Pricing Estimates
- Use case: UC-05
- Rationale: exchange rates and CC-based duty move the price, so it must be calculated.
- Depends on: F-02
- Priority: High
- Owner: project team
- User requirement: The system shall estimate prices from the current exchange rate and the duty for the engine's CC size.
- System requirements:
  - SR-1: The system shall store the vehicle's base price in its foreign currency.
  - SR-2: The system shall calculate the price from the current exchange rate and the CC duty percentage.
  - SR-3: The system shall show the final estimated local price.
- Acceptance criteria:
  - AC-1 [SR-1, SR-2, SR-3]: Changing the stored exchange rate changes the price shown.
  - AC-2 [SR-2]: Vehicles of different CC sizes get the correct duty.
- Test scenarios:
  - TS-1 [AC-1]: Verify the price before and after changing the exchange rate.
  - TS-2 [AC-2]: Verify the duty on a small-engine car against a heavy equipment vehicle.

#### F-06: Shipment Status and ETA Updating
- Use case: UC-06
- Rationale: staff must update records when suppliers report changes.
- Depends on: F-02
- Priority: High
- Owner: project team
- User requirement: The system shall let authorised staff change a shipment's status and estimated arrival date.
- System requirements:
  - SR-1: The system shall provide a way to change a vehicle's transit status.
  - SR-2: The system shall let staff replace the estimated arrival date.
  - SR-3: The system shall save changes so tracking searches show them at once.
- Acceptance criteria:
  - AC-1 [SR-1, SR-3]: Changing the status updates the vehicle's record.
  - AC-2 [SR-2, SR-3]: A new arrival date shows on the next Bill of Lading search.
- Test scenarios:
  - TS-1 [AC-1]: Verify that an authorised user can change a shipment from In Transit to Arrived.
  - TS-2 [AC-2]: Verify that a new arrival date replaces the old one in a Bill of Lading search.

## 3 Non-functional requirements

### 3.1 Performance
1. Tracking by Bill of Lading number shall return in under 3 seconds.
2. Customer search should return filtered results within 2 seconds.
3. The system shall support at least 15 users at once within those times.
4. The price estimate should appear as soon as a vehicle profile loads.

### 3.2 Safety and security
1. Data shall be backed up so no shipment or inventory records are lost.
2. Deleting a vehicle or shipment shall hide it (soft delete) rather than erase it.
3. Staff shall sign in for admin functions and be limited by role.
4. All traffic shall use HTTPS.
5. All inputs (customer search, Bill of Lading number) shall be checked to block malicious input and SQL injection.

### 3.3 Quality attributes
1. Maintainability: duty and exchange rates are stored as data staff can update, without code changes.
2. Usability: new staff do standard tasks with little training; a first-time customer can filter for a model without help.
3. Reliability: available through all business hours, on managed cloud hosting.

## 4 Appendices

### 4.1 Interview summary
See [karmanjahni-brief.md](karmanjahni-brief.md).

### 4.2 Traceability matrix
| Use case | Feature | Priority | System requirements | Acceptance criteria → SR | Test scenarios → AC |
|---|---|---|---|---|---|
| UC-02 | F-01 Shipment and Inventory Tracking | High | SR-1, SR-2, SR-3 | AC-1 → SR-1, SR-2; AC-2 → SR-3 | TS-1 → AC-1; TS-2 → AC-1; TS-3 → AC-2; TS-4 → AC-2 |
| UC-01 | F-02 Manual Data Entry | High | SR-1, SR-2, SR-3 | AC-1 → SR-1, SR-3; AC-2 → SR-2 | TS-1 → AC-1; TS-2 → AC-1; TS-3 → AC-2; TS-4 → AC-2 |
| UC-03 | F-03 Mobile Portability Access | High | SR-1, SR-2, SR-3 | AC-1 → SR-1; AC-2 → SR-2; AC-3 → SR-3 | TS-1 → AC-1; TS-2 → AC-2; TS-3 → AC-3 |
| UC-04 | F-04 Customer Interface Search | Medium | SR-1, SR-2, SR-3 | AC-1 → SR-1, SR-2; AC-2 → SR-3 | TS-1 → AC-1; TS-2 → AC-1; TS-3 → AC-2; TS-4 → AC-2 |
| UC-05 | F-05 Dynamic Pricing Estimates | High | SR-1, SR-2, SR-3 | AC-1 → SR-1, SR-2, SR-3; AC-2 → SR-2 | TS-1 → AC-1; TS-2 → AC-2 |
| UC-06 | F-06 Shipment Status and ETA Updating | High | SR-1, SR-2, SR-3 | AC-1 → SR-1, SR-3; AC-2 → SR-2, SR-3 | TS-1 → AC-1; TS-2 → AC-2 |

### 4.3 Change log
None yet. (Agentsar note: in the original SRS, F-05/SR-1 was not proved by any acceptance criterion; `_tools/trace.py` found it, and AC-1 now names SR-1.)
