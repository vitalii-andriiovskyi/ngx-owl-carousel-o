import {
  Component,
  NgZone,
  ElementRef,
  HostListener,
  Renderer2,
  OnInit,
  OnDestroy,
  input,
  computed,
  ChangeDetectionStrategy,
} from '@angular/core';
import { CarouselService, Coords } from '../../services/carousel.service';
import { Subject, Subscription } from 'rxjs';
import { first } from 'rxjs/operators';
import { StageData } from '../../models/stage-data.model';
import { SlideModel } from '../../models/slide.model';
import { AnimateService } from '../../services/animate.service';
@Component({
  selector: 'owl-stage',
  template: `
    <div>
      <div
        class="owl-stage"
        [style]="{
          width: (stageData()?.width || '') + 'px',
          transform: stageData()?.transform,
          transition: stageData()?.transition,
          'padding-left': stageData()?.paddingL
            ? stageData()?.paddingL + 'px'
            : '',
          'padding-right': stageData()?.paddingR
            ? stageData()?.paddingR + 'px'
            : ''
        }"
        (transitionend)="onTransitionEnd()"
      >
        @for(slide of slidesData(); track slide.id; let i = $index) {
        <div
          class="owl-item"
          [class]="slide.classes"
          [style]="{
            width: slide.width + 'px',
            'margin-left': slide.marginL ? slide.marginL + 'px' : '',
            'margin-right': slide.marginR ? slide.marginR + 'px' : '',
            left: slide.left
          }"
          (animationend)="clear(slide.id)"
          [id]="slide.id"
          role="group"
          [attr.aria-label]="
            'Slide ' + getActualSlideNumber(slide.id) + ' of ' + slidesCount()
          "
          [attr.aria-hidden]="!slide.isActive ? 'true' : null"
        >
          @if(slide.load) {
          <ng-template
            [ngTemplateOutlet]="slide.tplRef"
            [ngTemplateOutletContext]="{
              $implicit: preparePublicSlide(slide),
              index: i
            }"
          >
          </ng-template>
          }
        </div>
        <!-- /.owl-item -->
        }
      </div>
      <!-- /.owl-stage -->
    </div>
  `,

  changeDetection: ChangeDetectionStrategy.Eager,
  standalone: false,
})
export class StageComponent implements OnInit, OnDestroy {
  /**
   * Object with settings which make carousel draggable by touch or mouse
   */
  owlDraggable = input<{
    isMouseDragable: boolean;
    isTouchDragable: boolean;
  }>();

  /**
   * Data of owl-stage
   */
  stageData = input<StageData | null>();

  /**
   *  Data of every slide
   */
  slidesData = input<SlideModel[]>();

  /**
   *  The number of actual slides without cloned ones
   */
  slidesCount = computed(
    () => this.slidesData()?.filter((slide) => !slide.isCloned)?.length
  );

  /**
   * Function wich will be returned after attaching listener to 'mousemove' event
   */
  listenerMouseMove?: () => void;
  /**
   * Function wich will be returned after attaching listener to 'touchmove' event
   */
  listenerTouchMove?: () => void;
  /**
   * Function wich will be returned after attaching listener to 'mousemove' event
   */
  listenerOneMouseMove?: () => void;
  /**
   * Function wich will be returned after attaching listener to 'touchmove' event
   */
  listenerOneTouchMove?: () => void;

  /**
   * Function wich will be returned after attaching listener to 'mouseup' event
   */
  listenerMouseUp?: () => void;
  /**
   * Function wich will be returned after attaching listener to 'touchend' event
   */
  listenerTouchEnd?: () => void;

  /**
   * Function wich will be returned after attaching listener to 'click' event
   */
  listenerOneClick!: () => void;

  listenerATag!: () => void;

  /**
   * Object with data needed for dragging
   */
  private _drag: any = {
    time: null,
    target: null,
    pointer: null,
    stage: {
      start: null,
      current: null,
    },
    direction: null,
    active: false,
    moving: false,
  };

  /**
   * Subject for notification when the carousel's rebuilding caused by resize event starts
   */
  private _oneDragMove$ = new Subject<any>();

  /**
   * Subsctiption to _oneDragMove$ Subject
   */
  private _oneMoveSubsription!: Subscription;

  preparePublicSlide = (slide: SlideModel): SlideModel => {
    const newSlide = { ...slide };
    delete newSlide.tplRef;
    return newSlide;
  };

  constructor(
    private zone: NgZone,
    private el: ElementRef,
    private renderer: Renderer2,
    private carouselService: CarouselService,
    private animateService: AnimateService
  ) {}

  @HostListener('mousedown', ['$event']) onMouseDown(event: MouseEvent) {
    if (this.owlDraggable()?.isMouseDragable) {
      this._onDragStart(event);
    }
  }

  @HostListener('touchstart', ['$event']) onTouchStart(event: TouchEvent) {
    if (event.targetTouches.length >= 2) {
      return false;
    }
    if (this.owlDraggable()?.isTouchDragable) {
      this._onDragStart(event);
    }
  }

  @HostListener('touchcancel', ['$event']) onTouchCancel(event: TouchEvent) {
    this._onDragEnd(event);
  }

  @HostListener('dragstart') onDragStart() {
    if (this.owlDraggable()?.isMouseDragable) {
      return false;
    }
  }

  @HostListener('selectstart') onSelectStart() {
    if (this.owlDraggable()?.isMouseDragable) {
      return false;
    }
  }

  ngOnInit() {
    this._oneMoveSubsription = this._oneDragMove$
      .pipe(first())
      .subscribe(() => {
        this._sendChanges();
      });
  }

  ngOnDestroy() {
    this._oneMoveSubsription.unsubscribe();
    // Destroying mid-gesture used to leave the document-level drag listeners
    // attached; they then fired against a stage that is gone.
    this._unbindDocumentDragListeners();
  }

  /**
   * Drops the document-level listeners attached during a drag.
   *
   * Safe when some or all of them were never attached: a `touchcancel` with no
   * matching `touchstart`, or a second start before the previous end.
   */
  private _unbindDocumentDragListeners() {
    this.listenerOneMouseMove?.();
    this.listenerOneTouchMove?.();
    this.listenerMouseMove?.();
    this.listenerTouchMove?.();
    this.listenerMouseUp?.();
    this.listenerTouchEnd?.();

    this.listenerOneMouseMove = undefined;
    this.listenerOneTouchMove = undefined;
    this.listenerMouseMove = undefined;
    this.listenerTouchMove = undefined;
    this.listenerMouseUp = undefined;
    this.listenerTouchEnd = undefined;
  }

  /**
   * Passes this to _oneMouseTouchMove();
   */
  bindOneMouseTouchMove = (ev: MouseEvent | TouchEvent) => {
    this._oneMouseTouchMove(ev);
  };

  /**
   * Passes this to _onDragMove();
   */
  bindOnDragMove = (ev: MouseEvent | TouchEvent) => {
    this._onDragMove(ev);
  };

  /**
   * Passes this to _onDragMove();
   */
  bindOnDragEnd = (ev: MouseEvent | TouchEvent) => {
    // this.zone.run(() => {
    this._onDragEnd(ev);
    // });
  };

  /**
   * Handles `touchstart` and `mousedown` events.
   * @todo Horizontal swipe threshold as option
   * @todo #261
   * @param event - The event arguments.
   */
  private _onDragStart(event: MouseEvent | TouchEvent): any {
    if (event.which === 3) {
      return;
    }

    // A second start without releasing the previous listeners leaks them.
    // WebKit synthesizes `mousedown` after `touchstart`, so this is reachable
    // in a normal touch gesture.
    this._unbindDocumentDragListeners();

    const stage: Coords = this._prepareDragging(event);
    this._drag.time = new Date().getTime();
    this._drag.target = event.target;
    this._drag.stage.start = stage;
    this._drag.stage.current = stage;
    this._drag.pointer = this._pointer(event);

    this.listenerMouseUp = this.renderer.listen(
      document,
      'mouseup',
      this.bindOnDragEnd
    );
    this.listenerTouchEnd = this.renderer.listen(
      document,
      'touchend',
      this.bindOnDragEnd
    );

    this.zone.runOutsideAngular(() => {
      this.listenerOneMouseMove = this.renderer.listen(
        document,
        'mousemove',
        this.bindOneMouseTouchMove
      );
      this.listenerOneTouchMove = this.renderer.listen(
        document,
        'touchmove',
        this.bindOneMouseTouchMove
      );
    });
  }

  /**
   * Attaches listeners to `touchmove` and `mousemove` events; initiates updating carousel after starting dragging
   * @param event event objech of mouse or touch event
   */
  private _oneMouseTouchMove(event: MouseEvent | TouchEvent) {
    if (!this._drag.pointer || !this._drag.stage.start) {
      return;
    }

    const delta = this._difference(this._drag.pointer, this._pointer(event));
    if (this.listenerATag) {
      this.listenerATag();
    }
    if (Math.abs(delta.x) < 3 && Math.abs(delta.y) < 3 && this._is('valid')) {
      return;
    }

    if (
      Math.abs(delta.x) < 3 &&
      Math.abs(delta.x) < Math.abs(delta.y) &&
      this._is('valid')
    ) {
      return;
    }
    this.listenerOneMouseMove?.();
    this.listenerOneTouchMove?.();
    this.listenerOneMouseMove = undefined;
    this.listenerOneTouchMove = undefined;
    this._drag.moving = true;

    this.blockClickAnchorInDragging(event);

    this.listenerMouseMove = this.renderer.listen(
      document,
      'mousemove',
      this.bindOnDragMove
    );
    this.listenerTouchMove = this.renderer.listen(
      document,
      'touchmove',
      this.bindOnDragMove
    );

    event.preventDefault();

    this._enterDragging();
    this._oneDragMove$.next(event);
    // this._sendChanges();
  }

  /**
   * Attaches handler to HTMLAnchorElement for preventing click while carousel is being dragged
   * @param event event object
   */
  private blockClickAnchorInDragging(event: any) {
    let target: HTMLElement | null = event.target;
    while (target && !(target instanceof HTMLAnchorElement)) {
      target = target.parentElement;
    }
    if (target instanceof HTMLAnchorElement) {
      this.listenerATag = this.renderer.listen(target, 'click', () => false);
    }
  }

  /**
   * Handles the `touchmove` and `mousemove` events.
   * @todo #261
   * @param event - The event arguments.
   */
  private _onDragMove(event: MouseEvent | TouchEvent) {
    // `CarouselService.difference()` already tolerates a null vector, so
    // `defineNewCoordsDrag` still returns coords while `_drag.stage.start` is
    // null and the read below throws. Issue #203.
    if (!this._drag.stage.start) {
      return;
    }

    let stage: Coords;
    const stageOrExit: boolean | Coords =
      this.carouselService.defineNewCoordsDrag(event, this._drag);

    if (stageOrExit === false) {
      return;
    }
    stage = stageOrExit as Coords;

    event.preventDefault();

    this._drag.stage.current = stage;
    this._animate(stage.x - this._drag.stage.start.x);
  }

  /**
   * Moves .owl-stage left-right
   * @param coordinate coordinate to be set to .owl-stage
   */
  private _animate(coordinate: number) {
    const stageEl = this.el.nativeElement?.children?.[0];

    if (!stageEl) {
      return;
    }

    this.renderer.setStyle(
      stageEl,
      'transform',
      `translate3d(${coordinate}px,0px,0px`
    );
    this.renderer.setStyle(stageEl, 'transition', '0s');
  }

  /**
   * Handles the `touchend` and `mouseup` events.
   * @todo #261
   * @todo Threshold for click event
   * @param event - The event arguments.
   */
  private _onDragEnd(event: MouseEvent | TouchEvent) {
    this.carouselService.owlDOMData.isGrab = false;

    const wasMoving = this._drag.moving;

    // `onTouchCancel` reaches this with no active gesture, so the unlisten
    // functions may never have been assigned. Release them before `_drag` is
    // reset below, so a late move cannot read a nulled `stage.start`.
    this._unbindDocumentDragListeners();

    if (wasMoving) {
      const stageEl = this.el.nativeElement?.children?.[0];

      if (stageEl) {
        this.renderer.setStyle(stageEl, 'transform', ``);
        this.renderer.setStyle(
          stageEl,
          'transition',
          this.carouselService.speed(
            +(this.carouselService?.settings?.dragEndSpeed || 0) ||
              this.carouselService.settings.smartSpeed
          ) /
            1000 +
            's'
        );
      }

      this._finishDragging(event);
    }

    this._drag = {
      time: null,
      target: null,
      pointer: null,
      stage: {
        start: null,
        current: null,
      },
      direction: null,
      active: false,
      moving: false,
    };

    // this.carouselService.trigger('dragged');
  }

  /**
   * Prepares data for dragging carousel. It starts after firing `touchstart` and `mousedown` events.
   * @param event - The event arguments.
   * @returns stage - object with 'x' and 'y' coordinates of .owl-stage
   */
  private _prepareDragging(event: any): Coords {
    return this.carouselService.prepareDragging(event);
  }

  /**
   * Attaches handler for 'click' event on any element in .owl-stage in order to prevent dragging when moving of cursor is less than 3px
   */
  private _oneClickHandler = () => {
    this.listenerOneClick = this.renderer.listen(
      this._drag.target,
      'click',
      () => false
    );
    this.listenerOneClick();
  };

  /**
   * Finishes dragging
   * @param event object event of 'mouseUp' of 'touchend' events
   */
  private _finishDragging(event: MouseEvent | TouchEvent) {
    this.carouselService.finishDragging(
      event,
      this._drag,
      this._oneClickHandler
    );
  }

  /**
   * Gets unified pointer coordinates from event.
   * @param event The `mousedown` or `touchstart` event.
   * @returns Contains `x` and `y` coordinates of current pointer position.
   */
  private _pointer(event: any): any {
    return this.carouselService.pointer(event);
  }

  /**
   * Gets the difference of two vectors.
   * @param first The first vector.
   * @param second The second vector.
   * @returns The difference.
   */
  private _difference(firstC: Coords, second: Coords): any {
    return this.carouselService.difference(firstC, second);
  }

  /**
   * Checks whether the carousel is in a specific state or not.
   * @param specificState The state to check.
   * @returns The flag which indicates if the carousel is busy.
   */
  private _is(specificState: string): boolean {
    return this.carouselService.is(specificState);
  }

  /**
   * Enters a state.
   * @param name The state name.
   */
  private _enter(name: string) {
    this.carouselService.enter(name);
  }

  /**
   * Sends all data needed for View.
   */
  private _sendChanges() {
    this.carouselService.sendChanges();
  }

  /**
   * Handler for transitioend event
   */
  onTransitionEnd() {
    this.carouselService.onTransitionEnd();
  }

  /**
   * Enters into a 'dragging' state
   */
  private _enterDragging() {
    this.carouselService.enterDragging();
  }

  /**
   * Handles the end of 'animationend' event
   * @param id Id of slides
   */
  clear(id: string) {
    this.animateService.clear(id);
  }

  protected getActualSlideNumber(slideId: string): number {
    const originalId = slideId.replace('cloned-', '').replace('-append', '');
    const index = this.slidesData()
      ?.filter((el) => !el.isCloned)
      ?.findIndex((slide) => slide.id === originalId);
    return (index || 0) + 1;
  }
}
